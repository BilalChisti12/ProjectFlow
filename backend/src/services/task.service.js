import { withOptionalTransaction } from '../config/db.js';
import { Activity } from '../models/Activity.js';
import { Attachment } from '../models/Attachment.js';
import { Comment } from '../models/Comment.js';
import { Project } from '../models/Project.js';
import { Task } from '../models/Task.js';
import { Team } from '../models/Team.js';
import { WorkspaceMember } from '../models/WorkspaceMember.js';
import { AppError } from '../utils/AppError.js';
import { escapeRegex } from '../utils/escapeRegex.js';
import {
  assertProjectRole,
  assertTaskAccess,
  getProjectRoleForUser,
  getUserTeamSets,
  getWorkspaceProjectCapabilities,
} from './access.service.js';
import { recordActivity } from './activity.service.js';
import { createNotification, notifyMany } from './notification.service.js';
import { deleteManyAttachmentObjects } from './storage.service.js';

function applyTaskStatusState(task, nextStatus, actorId) {
  task.status = nextStatus;
  if (nextStatus === 'COMPLETED') {
    task.completedAt = task.completedAt || new Date();
    task.progress = 100;
    task.reviewStatus = 'APPROVED';
    task.reviewedBy = actorId;
    return;
  }

  task.completedAt = null;
  if (nextStatus === 'IN_REVIEW') {
    task.reviewStatus = 'PENDING_REVIEW';
    task.reviewedBy = null;
    task.reviewNotes = '';
  } else if (nextStatus === 'CHANGES_REQUESTED') {
    task.reviewStatus = 'CHANGES_REQUESTED';
  } else {
    task.reviewStatus = 'NONE';
    task.reviewedBy = null;
    task.reviewNotes = '';
  }
}

const USER_PUBLIC_FIELDS = '_id name email jobTitle department avatarColor';

const ALLOWED_TRANSITIONS = {
  BACKLOG: ['TODO', 'IN_PROGRESS', 'BLOCKED'],
  TODO: ['BACKLOG', 'IN_PROGRESS', 'IN_REVIEW', 'BLOCKED', 'COMPLETED'],
  IN_PROGRESS: ['BACKLOG', 'TODO', 'IN_REVIEW', 'BLOCKED', 'COMPLETED'],
  IN_REVIEW: ['IN_PROGRESS', 'CHANGES_REQUESTED', 'COMPLETED', 'BLOCKED'],
  CHANGES_REQUESTED: ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'BLOCKED'],
  COMPLETED: ['TODO', 'IN_PROGRESS', 'CHANGES_REQUESTED'],
  BLOCKED: ['BACKLOG', 'TODO', 'IN_PROGRESS'],
};

async function validateStatusTransition({
  workspaceId,
  task,
  nextStatus,
  actorRole,
  workspaceSettings,
}) {
  if (!nextStatus || nextStatus === task.status) return;

  const allowedTargets = ALLOWED_TRANSITIONS[task.status] || [];
  if (!allowedTargets.includes(nextStatus)) {
    throw new AppError(
      `Invalid status transition from ${task.status} to ${nextStatus}`,
      400,
      'INVALID_STATUS_TRANSITION'
    );
  }

  // Only reviewers (ADMIN, PROJECT_MANAGER, TEAM_LEAD) can approve or mark COMPLETED
  if (nextStatus === 'COMPLETED') {
    if (actorRole === 'MEMBER') {
      throw new AppError(
        'Team Members must submit tasks for review instead of marking them completed directly',
        403,
        'REVIEW_REQUIRED'
      );
    }
    if (
      workspaceSettings?.requireTeamLeadReview !== false &&
      actorRole === 'TEAM_LEAD' &&
      task.status !== 'IN_REVIEW' &&
      task.status !== 'IN_PROGRESS'
    ) {
      throw new AppError(
        'Tasks must be worked on or submitted for review before completion',
        400,
        'INVALID_STATUS_TRANSITION'
      );
    }
  }

  if (
    task.status === 'IN_REVIEW' &&
    nextStatus === 'CHANGES_REQUESTED' &&
    actorRole === 'MEMBER'
  ) {
    throw new AppError(
      'Only Team Leads, Project Managers, or Admins can request changes on reviewed tasks',
      403,
      'FORBIDDEN'
    );
  }

  // Respect task dependencies before starting or completing work
  if (
    (nextStatus === 'IN_PROGRESS' || nextStatus === 'COMPLETED') &&
    task.dependencies &&
    task.dependencies.length > 0
  ) {
    const incompleteDeps = await Task.find({
      workspaceId,
      _id: { $in: task.dependencies },
      status: { $ne: 'COMPLETED' },
    })
      .select('taskKey')
      .lean();

    if (incompleteDeps.length > 0) {
      const keys = incompleteDeps.map((d) => d.taskKey).join(', ');
      throw new AppError(
        `Cannot move to ${nextStatus} until dependencies complete: ${keys}`,
        409,
        'DEPENDENCY_INCOMPLETE'
      );
    }
  }
}

async function assertAssigneeAllowed(workspaceId, membership, projectRole, assigneeId, teamId = null) {
  if (!assigneeId) return null;

  const targetMembership = await WorkspaceMember.findOne({
    workspaceId,
    userId: assigneeId,
    status: { $nin: ['REMOVED', 'DEACTIVATED'] },
    isActive: { $ne: false },
  }).lean();

  if (!targetMembership) {
    throw new AppError(
      'Assignee must be an active member of this workspace',
      400,
      'ASSIGNEE_NOT_IN_WORKSPACE'
    );
  }

  if (projectRole === 'TEAM_LEAD') {
    const { ledTeamIds, ledMemberIds } = await getUserTeamSets(workspaceId, membership.userId);
    const isSelf = String(assigneeId) === String(membership.userId);
    const inLedMembers = ledMemberIds.includes(String(assigneeId));
    const teamMatches = teamId && ledTeamIds.some((id) => String(id) === String(teamId));

    if (!isSelf && !inLedMembers && !teamMatches) {
      throw new AppError(
        'Team Leads can only assign tasks to themselves or members of their assigned teams',
        403,
        'FORBIDDEN'
      );
    }
  }

  return assigneeId;
}

async function validateTaskDependencies(workspaceId, projectId, taskId, dependencies = []) {
  const uniqueIds = [...new Set((dependencies || []).filter(Boolean).map(String))];
  const targetStr = taskId ? String(taskId) : null;
  if (targetStr && uniqueIds.includes(targetStr)) {
    throw new AppError('A task cannot depend on itself', 400, 'INVALID_DEPENDENCY');
  }

  if (uniqueIds.length > 0) {
    const count = await Task.countDocuments({
      workspaceId,
      projectId,
      _id: { $in: uniqueIds },
    });
    if (count !== uniqueIds.length) {
      throw new AppError(
        'Dependencies must belong to the same project',
        400,
        'INVALID_DEPENDENCY'
      );
    }

    if (targetStr) {
      const visited = new Set();
      let frontier = [...uniqueIds];
      let depth = 0;
      const maxDepth = 50;

      while (frontier.length > 0 && depth < maxDepth) {
        if (frontier.includes(targetStr)) {
          throw new AppError(
            'Circular task dependency detected',
            400,
            'CIRCULAR_DEPENDENCY'
          );
        }

        const batch = frontier.filter((id) => !visited.has(id));
        if (batch.length === 0) break;
        for (const id of batch) visited.add(id);

        const upstreamTasks = await Task.find({
          workspaceId,
          projectId,
          _id: { $in: batch },
        })
          .select('dependencies')
          .lean();

        const nextSet = new Set();
        for (const row of upstreamTasks) {
          for (const depId of row.dependencies || []) {
            const depStr = String(depId);
            if (depStr === targetStr) {
              throw new AppError(
                'Circular task dependency detected',
                400,
                'CIRCULAR_DEPENDENCY'
              );
            }
            if (!visited.has(depStr)) nextSet.add(depStr);
          }
        }
        frontier = [...nextSet];
        depth += 1;
      }
    }
  }

  return uniqueIds;
}

async function getMutableProjectOrThrow(workspaceId, projectId) {
  const project = await Project.findOne({ _id: projectId, workspaceId }).lean();
  if (!project) {
    throw new AppError('Project not found', 404, 'PROJECT_NOT_FOUND');
  }
  if (project.status === 'ARCHIVED') {
    throw new AppError(
      'Cannot create or modify tasks in an archived project',
      409,
      'PROJECT_ARCHIVED'
    );
  }
  return project;
}

async function getNextColumnPosition(workspaceId, projectId, status) {
  const lastTask = await Task.findOne({ workspaceId, projectId, status })
    .sort({ position: -1 })
    .select('position')
    .lean();

  return (lastTask?.position ?? 0) + 1000;
}

async function computePositionForIndex(workspaceId, projectId, taskId, status, targetIndex) {
  const siblings = await Task.find({
    workspaceId,
    projectId,
    status,
    _id: { $ne: taskId },
  })
    .sort({ position: 1, updatedAt: 1, _id: 1 })
    .limit(500)
    .select('_id position')
    .lean();

  if (siblings.length === 0) return 1000;

  const clampedIndex = Math.max(0, Math.min(targetIndex, siblings.length));
  if (clampedIndex === 0) {
    const firstPos = siblings[0].position;
    if (firstPos > 1) return firstPos / 2;
    await Task.bulkWrite(
      siblings.map((doc, idx) => ({
        updateOne: {
          filter: { _id: doc._id, workspaceId },
          update: { $set: { position: (idx + 2) * 1000 } },
        },
      }))
    );
    return 1000;
  }

  if (clampedIndex === siblings.length) {
    return siblings[siblings.length - 1].position + 1000;
  }

  const prevPos = siblings[clampedIndex - 1].position;
  const nextPos = siblings[clampedIndex].position;
  const gap = nextPos - prevPos;
  if (gap >= 0.02) return prevPos + gap / 2;

  await Task.bulkWrite(
    siblings.map((doc, idx) => ({
      updateOne: {
        filter: { _id: doc._id, workspaceId },
        update: { $set: { position: ((idx >= clampedIndex ? idx + 1 : idx) + 1) * 1000 } },
      },
    }))
  );
  return (clampedIndex + 1) * 1000;
}

function buildTaskQueryFromFilters(baseFilter, query, actorUserId = null) {
  const andFilters = [baseFilter];

  if (query.projectId) andFilters.push({ projectId: query.projectId });
  if (query.teamId) andFilters.push({ teamId: query.teamId });
  if (query.parentTaskId === 'root') {
    andFilters.push({ parentTaskId: null });
  } else if (query.parentTaskId) {
    andFilters.push({ parentTaskId: query.parentTaskId });
  }
  if (query.status) andFilters.push({ status: query.status });
  if (query.excludeStatus) andFilters.push({ status: { $ne: query.excludeStatus } });
  if (query.priority) andFilters.push({ priority: query.priority });
  if (query.reviewStatus) andFilters.push({ reviewStatus: query.reviewStatus });
  if (query.pendingExtension === 'true') {
    andFilters.push({ 'deadlineExtensionRequest.status': 'PENDING' });
  } else if (query.pendingExtension === 'false') {
    andFilters.push({ 'deadlineExtensionRequest.status': { $ne: 'PENDING' } });
  }

  if (query.assigneeScope === 'me' && actorUserId) {
    andFilters.push({ assigneeId: actorUserId });
  } else if (query.assigneeId === 'unassigned') {
    andFilters.push({ assigneeId: null });
  } else if (query.assigneeId) {
    andFilters.push({ assigneeId: query.assigneeId });
  }

  if (query.overdue === 'true') {
    andFilters.push({
      dueDate: { $lt: new Date() },
      status: { $ne: 'COMPLETED' },
    });
  }

  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), 'i');
    andFilters.push({ $or: [{ title: regex }, { taskKey: regex }] });
  }

  return andFilters.length === 1 ? andFilters[0] : { $and: andFilters };
}

export async function listWorkspaceTasks(workspaceId, membership, query = {}) {
  const { role, userId } = membership;
  let baseFilter = { workspaceId };

  if (role !== 'ADMIN') {
    const caps = await getWorkspaceProjectCapabilities(workspaceId, membership);
    baseFilter = {
      workspaceId,
      $or: [
        { assigneeId: userId },
        { reporterId: userId },
        ...(caps.managedProjectIds.length > 0
          ? [{ projectId: { $in: caps.managedProjectIds } }]
          : []),
        ...(caps.ledProjectIds.length > 0 ? [{ projectId: { $in: caps.ledProjectIds } }] : []),
        ...(caps.ledTeamIds.length > 0 ? [{ teamId: { $in: caps.ledTeamIds } }] : []),
        ...(caps.ledMemberIds.length > 0 ? [{ assigneeId: { $in: caps.ledMemberIds } }] : []),
      ],
    };
  }

  const finalFilter = buildTaskQueryFromFilters(baseFilter, query, userId);
  const page = query.page || 1;
  const limit = query.limit || 100;
  const skip = (page - 1) * limit;

  const [tasks, total] = await Promise.all([
    Task.find(finalFilter)
      .sort({ dueDate: 1, updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('assigneeId', USER_PUBLIC_FIELDS)
      .populate('reporterId', USER_PUBLIC_FIELDS)
      .populate('projectId', '_id key name status managerId')
      .populate('teamId', '_id name')
      .populate('parentTaskId', '_id taskKey title status')
      .lean(),
    Task.countDocuments(finalFilter),
  ]);

  return {
    data: tasks,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function listProjectTasks(workspaceId, membership, projectId, query = {}) {
  const { projectRole } = await assertProjectRole(workspaceId, membership, projectId);

  let baseFilter = { workspaceId, projectId };
  if (projectRole === 'MEMBER') {
    baseFilter = {
      workspaceId,
      projectId,
      $or: [{ assigneeId: membership.userId }, { reporterId: membership.userId }],
    };
  }

  const finalFilter = buildTaskQueryFromFilters(baseFilter, query, membership.userId);
  const page = query.page || 1;
  const limit = query.limit || 100;
  const skip = (page - 1) * limit;

  const [tasks, total] = await Promise.all([
    Task.find(finalFilter)
      .sort({ status: 1, position: 1, updatedAt: 1, _id: 1 })
      .skip(skip)
      .limit(limit)
      .populate('assigneeId', USER_PUBLIC_FIELDS)
      .populate('reporterId', USER_PUBLIC_FIELDS)
      .populate('teamId', '_id name')
      .populate('parentTaskId', '_id taskKey title status')
      .lean(),
    Task.countDocuments(finalFilter),
  ]);

  return {
    data: tasks,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function createTask(workspaceId, membership, projectId, actor, payload) {
  const { projectRole } = await assertProjectRole(workspaceId, membership, projectId, [
    'ADMIN',
    'PROJECT_MANAGER',
    'TEAM_LEAD',
  ]);
  await getMutableProjectOrThrow(workspaceId, projectId);

  if (projectRole === 'TEAM_LEAD' && !payload.parentTaskId) {
    throw new AppError(
      'Team Leads create subtasks linked to a parent task; Project Managers create major tasks',
      403,
      'FORBIDDEN'
    );
  }

  if (payload.parentTaskId) {
    const parent = await Task.findOne({
      _id: payload.parentTaskId,
      workspaceId,
      projectId,
    }).lean();
    if (!parent) {
      throw new AppError('Parent task not found in this project', 404, 'TASK_NOT_FOUND');
    }
  }

  if (payload.teamId) {
    const teamExists = await Team.exists({ _id: payload.teamId, workspaceId });
    if (!teamExists) {
      throw new AppError('Team not found in this workspace', 400, 'INVALID_TEAM');
    }
  }

  await assertAssigneeAllowed(workspaceId, membership, projectRole, payload.assigneeId, payload.teamId);
  const validatedDeps = await validateTaskDependencies(
    workspaceId,
    projectId,
    null,
    payload.dependencies
  );

  const initialStatus = payload.status || 'TODO';
  if (initialStatus === 'COMPLETED' && projectRole === 'MEMBER') {
    throw new AppError('Members cannot create already-completed tasks', 403, 'FORBIDDEN');
  }

  const beforeProject = await Project.findOneAndUpdate(
    { _id: projectId, workspaceId, status: { $ne: 'ARCHIVED' } },
    { $inc: { nextTaskSeq: 1 } },
    { new: false }
  ).lean();

  if (!beforeProject) {
    await getMutableProjectOrThrow(workspaceId, projectId);
    throw new AppError('Unable to allocate task key', 409, 'PROJECT_ARCHIVED');
  }

  const taskNumber = beforeProject.nextTaskSeq;
  const taskKey = `${beforeProject.key}-${taskNumber}`;
  const position = await getNextColumnPosition(workspaceId, projectId, initialStatus);

  const task = await Task.create({
    workspaceId,
    projectId,
    teamId: payload.teamId ?? null,
    parentTaskId: payload.parentTaskId ?? null,
    dependencies: validatedDeps,
    taskNumber,
    taskKey,
    title: payload.title,
    description: payload.description || '',
    status: initialStatus,
    priority: payload.priority || 'MEDIUM',
    progress: initialStatus === 'COMPLETED' ? 100 : 0,
    position,
    assigneeId: payload.assigneeId ?? null,
    reporterId: actor._id,
    startDate: payload.startDate ?? null,
    dueDate: payload.dueDate ?? null,
    completedAt: initialStatus === 'COMPLETED' ? new Date() : null,
    reviewStatus: initialStatus === 'IN_REVIEW' ? 'PENDING_REVIEW' : 'NONE',
  });

  await recordActivity({
    workspaceId,
    projectId,
    taskId: task._id,
    actor,
    action: 'TASK_CREATED',
    summary: `created ${task.taskKey}: ${task.title}`,
    metadata: { taskKey: task.taskKey, status: initialStatus, parentTaskId: task.parentTaskId },
  });

  if (task.assigneeId) {
    await recordActivity({
      workspaceId,
      projectId,
      taskId: task._id,
      actor,
      action: 'TASK_ASSIGNED',
      summary: `assigned ${task.taskKey}`,
      metadata: { taskKey: task.taskKey, assigneeId: task.assigneeId },
    });

    await createNotification({
      workspaceId,
      recipientId: task.assigneeId,
      actorId: actor._id,
      type: 'TASK_ASSIGNED',
      title: `New task assigned: ${task.taskKey}`,
      message: `${actor.name} assigned "${task.title}" to you.`,
      entityType: 'TASK',
      entityId: task._id,
      link: `projects/${projectId}/board?task=${task._id}`,
      prefKey: 'taskAssigned',
    });
  }

  return Task.findOne({ _id: task._id, workspaceId })
    .populate('assigneeId', USER_PUBLIC_FIELDS)
    .populate('reporterId', USER_PUBLIC_FIELDS)
    .populate('teamId', '_id name')
    .populate('parentTaskId', '_id taskKey title status')
    .lean();
}

export async function getTaskDetails(workspaceId, membership, taskId) {
  const task = await Task.findOne({ _id: taskId, workspaceId })
    .populate('assigneeId', USER_PUBLIC_FIELDS)
    .populate('reporterId', USER_PUBLIC_FIELDS)
    .populate('reviewedBy', USER_PUBLIC_FIELDS)
    .populate('projectId', '_id name key status managerId')
    .populate('teamId', '_id name leadId')
    .populate('parentTaskId', '_id taskKey title status')
    .populate('dependencies', '_id taskKey title status')
    .lean();

  if (!task) {
    throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
  }

  await assertTaskAccess(workspaceId, membership, {
    ...task,
    projectId: task.projectId?._id || task.projectId,
    assigneeId: task.assigneeId?._id || task.assigneeId,
    reporterId: task.reporterId?._id || task.reporterId,
    teamId: task.teamId?._id || task.teamId,
  });

  const [comments, activities, subtasks, attachments] = await Promise.all([
    Comment.find({ workspaceId, taskId })
      .sort({ createdAt: 1 })
      .populate('authorId', USER_PUBLIC_FIELDS)
      .lean(),
    Activity.find({ workspaceId, taskId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
    Task.find({ workspaceId, parentTaskId: task._id })
      .sort({ createdAt: 1 })
      .populate('assigneeId', USER_PUBLIC_FIELDS)
      .select('_id taskKey title status priority progress dueDate assigneeId')
      .lean(),
    Attachment.find({ workspaceId, taskId: task._id })
      .sort({ createdAt: -1 })
      .populate('uploadedBy', USER_PUBLIC_FIELDS)
      .lean(),
  ]);

  return { task, comments, activities, subtasks, attachments };
}

export async function updateTask(
  workspaceId,
  membership,
  workspaceSettings,
  actor,
  taskId,
  updates
) {
  const task = await Task.findOne({ _id: taskId, workspaceId });
  if (!task) {
    throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
  }

  await assertTaskAccess(workspaceId, membership, task);
  const project = await getMutableProjectOrThrow(workspaceId, task.projectId);
  const projectRole = (await getProjectRoleForUser(workspaceId, membership, project)) || 'MEMBER';

  const isMember = projectRole === 'MEMBER';

  if (isMember) {
    if (
      updates.title !== undefined ||
      updates.description !== undefined ||
      updates.priority !== undefined ||
      updates.teamId !== undefined ||
      updates.dependencies !== undefined ||
      updates.startDate !== undefined ||
      updates.dueDate !== undefined ||
      (updates.assigneeId !== undefined &&
        String(updates.assigneeId || '') !== String(task.assigneeId || ''))
    ) {
      throw new AppError(
        'Team Members can only update status, progress, or blocker reason on their assigned tasks',
        403,
        'FORBIDDEN'
      );
    }
  }

  if (updates.assigneeId !== undefined) {
    await assertAssigneeAllowed(
      workspaceId,
      membership,
      projectRole,
      updates.assigneeId,
      updates.teamId !== undefined ? updates.teamId : task.teamId
    );
  }

  if (updates.dependencies !== undefined) {
    task.dependencies = await validateTaskDependencies(
      workspaceId,
      task.projectId,
      task._id,
      updates.dependencies
    );
  }

  if (updates.status !== undefined) {
    await validateStatusTransition({
      workspaceId,
      task,
      nextStatus: updates.status,
      actorRole: projectRole,
      workspaceSettings,
    });
  }

  const candidateStartDate =
    updates.startDate !== undefined ? updates.startDate : task.startDate;
  const candidateDueDate = updates.dueDate !== undefined ? updates.dueDate : task.dueDate;
  if (
    candidateStartDate &&
    candidateDueDate &&
    new Date(candidateDueDate) < new Date(candidateStartDate)
  ) {
    throw new AppError('Due date cannot precede start date', 400, 'INVALID_DATES');
  }

  const previousStatus = task.status;
  const previousAssignee = task.assigneeId ? task.assigneeId.toString() : null;
  const previousDueDate = task.dueDate ? task.dueDate.toISOString() : null;

  if (updates.title !== undefined) task.title = updates.title;
  if (updates.description !== undefined) task.description = updates.description;
  if (updates.priority !== undefined) task.priority = updates.priority;
  if (updates.teamId !== undefined) task.teamId = updates.teamId;
  if (updates.startDate !== undefined) task.startDate = updates.startDate;
  if (updates.dueDate !== undefined) task.dueDate = updates.dueDate;
  if (updates.position !== undefined) task.position = updates.position;
  if (updates.assigneeId !== undefined) task.assigneeId = updates.assigneeId;
  if (updates.blockedReason !== undefined) task.blockedReason = updates.blockedReason;
  if (updates.progress !== undefined) task.progress = updates.progress;

  if (updates.status !== undefined && updates.status !== previousStatus) {
    applyTaskStatusState(task, updates.status, actor._id);

    if (updates.position === undefined) {
      task.position = await getNextColumnPosition(
        workspaceId,
        task.projectId,
        updates.status
      );
    }
  }

  await task.save();

  const nextAssignee = task.assigneeId ? task.assigneeId.toString() : null;
  const nextDueDate = task.dueDate ? task.dueDate.toISOString() : null;

  if (updates.status !== undefined && updates.status !== previousStatus) {
    const action =
      task.status === 'IN_REVIEW'
        ? 'TASK_SUBMITTED_REVIEW'
        : task.status === 'COMPLETED'
          ? 'TASK_APPROVED'
          : task.status === 'BLOCKED'
            ? 'TASK_BLOCKED'
            : 'TASK_STATUS_CHANGED';

    await recordActivity({
      workspaceId,
      projectId: task.projectId,
      taskId: task._id,
      actor,
      action,
      summary: `moved ${task.taskKey} from ${previousStatus} to ${task.status}`,
      metadata: { from: previousStatus, to: task.status },
    });

    if (task.status === 'IN_REVIEW') {
      const reviewerIds = [...(project.teamLeadIds || []), project.managerId];
      await notifyMany({
        workspaceId,
        recipientIds: reviewerIds,
        actorId: actor._id,
        type: 'REVIEW_SUBMITTED',
        title: `Task ready for review: ${task.taskKey}`,
        message: `${actor.name} submitted "${task.title}" for review.`,
        entityType: 'TASK',
        entityId: task._id,
        link: `projects/${task.projectId}/board?task=${task._id}`,
        prefKey: 'taskReviewed',
      });
    }
  } else if (updates.assigneeId !== undefined && nextAssignee !== previousAssignee) {
    await recordActivity({
      workspaceId,
      projectId: task.projectId,
      taskId: task._id,
      actor,
      action: 'TASK_ASSIGNED',
      summary: nextAssignee
        ? `updated assignee on ${task.taskKey}`
        : `unassigned ${task.taskKey}`,
      metadata: { assigneeId: nextAssignee },
    });

    if (nextAssignee) {
      await createNotification({
        workspaceId,
        recipientId: nextAssignee,
        actorId: actor._id,
        type: 'TASK_ASSIGNED',
        title: `Assigned task ${task.taskKey}`,
        message: `${actor.name} assigned "${task.title}" to you.`,
        entityType: 'TASK',
        entityId: task._id,
        link: `projects/${task.projectId}/board?task=${task._id}`,
        prefKey: 'taskAssigned',
      });
    }
  } else if (updates.dueDate !== undefined && nextDueDate !== previousDueDate) {
    await recordActivity({
      workspaceId,
      projectId: task.projectId,
      taskId: task._id,
      actor,
      action: 'DEADLINE_MODIFIED',
      summary: `updated due date on ${task.taskKey}`,
      metadata: { dueDate: nextDueDate },
    });
  } else {
    await recordActivity({
      workspaceId,
      projectId: task.projectId,
      taskId: task._id,
      actor,
      action: 'TASK_UPDATED',
      summary: `updated details on ${task.taskKey}`,
      metadata: {},
    });
  }

  return Task.findOne({ _id: task._id, workspaceId })
    .populate('assigneeId', USER_PUBLIC_FIELDS)
    .populate('reporterId', USER_PUBLIC_FIELDS)
    .populate('teamId', '_id name')
    .lean();
}

export async function moveTask(
  workspaceId,
  membership,
  workspaceSettings,
  actor,
  taskId,
  { status, position, targetIndex, blockedReason }
) {
  const task = await Task.findOne({ _id: taskId, workspaceId });
  if (!task) {
    throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
  }

  await assertTaskAccess(workspaceId, membership, task);
  const project = await getMutableProjectOrThrow(workspaceId, task.projectId);
  const projectRole = (await getProjectRoleForUser(workspaceId, membership, project)) || 'MEMBER';

  await validateStatusTransition({
    workspaceId,
    task,
    nextStatus: status,
    actorRole: projectRole,
    workspaceSettings,
  });

  const previousStatus = task.status;
  let nextPosition = position;

  if (nextPosition === undefined) {
    if (targetIndex !== undefined) {
      nextPosition = await computePositionForIndex(
        workspaceId,
        task.projectId,
        task._id,
        status,
        targetIndex
      );
    } else if (status !== previousStatus) {
      nextPosition = await getNextColumnPosition(workspaceId, task.projectId, status);
    } else {
      nextPosition = task.position;
    }
  }

  task.position = nextPosition;
  if (blockedReason !== undefined) task.blockedReason = blockedReason;

  applyTaskStatusState(task, status, actor._id);

  await task.save();

  if (status !== previousStatus) {
    await recordActivity({
      workspaceId,
      projectId: task.projectId,
      taskId: task._id,
      actor,
      action: status === 'IN_REVIEW' ? 'TASK_SUBMITTED_REVIEW' : 'TASK_STATUS_CHANGED',
      summary: `moved ${task.taskKey} from ${previousStatus} to ${status}`,
      metadata: { from: previousStatus, to: status },
    });

    if (status === 'IN_REVIEW') {
      await notifyMany({
        workspaceId,
        recipientIds: [...(project.teamLeadIds || []), project.managerId],
        actorId: actor._id,
        type: 'REVIEW_SUBMITTED',
        title: `Task awaiting review: ${task.taskKey}`,
        message: `${actor.name} moved "${task.title}" to In Review.`,
        entityType: 'TASK',
        entityId: task._id,
        link: `projects/${task.projectId}/board?task=${task._id}`,
        prefKey: 'taskReviewed',
      });
    }
  }

  return Task.findOne({ _id: task._id, workspaceId })
    .populate('assigneeId', USER_PUBLIC_FIELDS)
    .populate('reporterId', USER_PUBLIC_FIELDS)
    .populate('teamId', '_id name')
    .lean();
}

export async function reviewTask(
  workspaceId,
  membership,
  actor,
  taskId,
  { decision, notes = '' }
) {
  const task = await Task.findOne({ _id: taskId, workspaceId });
  if (!task) {
    throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
  }

  await assertTaskAccess(workspaceId, membership, task);
  const project = await getMutableProjectOrThrow(workspaceId, task.projectId);
  const projectRole = await getProjectRoleForUser(workspaceId, membership, project);
  if (!['ADMIN', 'PROJECT_MANAGER', 'TEAM_LEAD'].includes(projectRole)) {
    throw new AppError(
      'Only Team Leads, Project Managers, or Admins for this project can review tasks',
      403,
      'FORBIDDEN'
    );
  }

  if (task.status !== 'IN_REVIEW') {
    throw new AppError(
      'Only tasks currently in IN_REVIEW can be approved or rejected',
      400,
      'NOT_IN_REVIEW'
    );
  }

  if (decision === 'APPROVE') {
    if (task.dependencies && task.dependencies.length > 0) {
      const incomplete = await Task.countDocuments({
        workspaceId,
        _id: { $in: task.dependencies },
        status: { $ne: 'COMPLETED' },
      });
      if (incomplete > 0) {
        throw new AppError(
          'Cannot approve task while dependency tasks remain incomplete',
          409,
          'DEPENDENCY_INCOMPLETE'
        );
      }
    }

    task.status = 'COMPLETED';
    task.reviewStatus = 'APPROVED';
    task.reviewedBy = actor._id;
    task.reviewNotes = notes;
    task.completedAt = new Date();
    task.progress = 100;
  } else {
    task.status = 'CHANGES_REQUESTED';
    task.reviewStatus = 'CHANGES_REQUESTED';
    task.reviewedBy = actor._id;
    task.reviewNotes = notes;
    task.completedAt = null;
  }

  await task.save();

  const action = decision === 'APPROVE' ? 'TASK_APPROVED' : 'TASK_CHANGES_REQUESTED';
  await recordActivity({
    workspaceId,
    projectId: task.projectId,
    taskId: task._id,
    actor,
    action,
    summary:
      decision === 'APPROVE'
        ? `approved ${task.taskKey} (marked Completed)`
        : `requested changes on ${task.taskKey}`,
    metadata: { decision, notes },
  });

  await notifyMany({
    workspaceId,
    recipientIds: [task.assigneeId, task.reporterId, project.managerId],
    actorId: actor._id,
    type: decision === 'APPROVE' ? 'REVIEW_APPROVED' : 'CHANGES_REQUESTED',
    title:
      decision === 'APPROVE'
        ? `Task approved: ${task.taskKey}`
        : `Changes requested: ${task.taskKey}`,
    message:
      decision === 'APPROVE'
        ? `${actor.name} approved "${task.title}".`
        : `${actor.name} requested changes on "${task.title}"${notes ? `: ${notes}` : '.'}`,
    entityType: 'TASK',
    entityId: task._id,
    link: `projects/${task.projectId}/board?task=${task._id}`,
    prefKey: 'taskReviewed',
  });

  return Task.findOne({ _id: task._id, workspaceId })
    .populate('assigneeId', USER_PUBLIC_FIELDS)
    .populate('reporterId', USER_PUBLIC_FIELDS)
    .populate('reviewedBy', USER_PUBLIC_FIELDS)
    .lean();
}

export async function requestDeadlineExtension(
  workspaceId,
  membership,
  actor,
  taskId,
  { requestedDueDate, reason }
) {
  const task = await Task.findOne({ _id: taskId, workspaceId });
  if (!task) {
    throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
  }

  await assertTaskAccess(workspaceId, membership, task);

  if (task.status === 'COMPLETED') {
    throw new AppError(
      'Cannot request a deadline extension for a completed task',
      400,
      'TASK_ALREADY_COMPLETED'
    );
  }

  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  if (new Date(requestedDueDate) < todayStart) {
    throw new AppError(
      'Requested due date cannot be in the past',
      400,
      'INVALID_EXTENSION_DATE'
    );
  }

  const project = await getMutableProjectOrThrow(workspaceId, task.projectId);

  task.deadlineExtensionRequest = {
    requestedDueDate,
    reason,
    status: 'PENDING',
    requestedBy: actor._id,
    reviewedBy: null,
    requestedAt: new Date(),
    reviewedAt: null,
  };
  await task.save();

  await recordActivity({
    workspaceId,
    projectId: task.projectId,
    taskId: task._id,
    actor,
    action: 'DEADLINE_EXTENSION_REQUESTED',
    summary: `requested deadline extension on ${task.taskKey}`,
    metadata: { requestedDueDate, reason },
  });

  await notifyMany({
    workspaceId,
    recipientIds: [...(project.teamLeadIds || []), project.managerId],
    actorId: actor._id,
    type: 'EXTENSION_DECISION',
    title: `Deadline extension requested: ${task.taskKey}`,
    message: `${actor.name} requested a new due date for "${task.title}": ${reason}`,
    entityType: 'TASK',
    entityId: task._id,
    link: `projects/${task.projectId}/board?task=${task._id}`,
  });

  return task.toObject();
}

export async function decideDeadlineExtension(
  workspaceId,
  membership,
  actor,
  taskId,
  { decision, notes = '' }
) {
  const task = await Task.findOne({ _id: taskId, workspaceId });
  if (!task) {
    throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
  }

  await assertTaskAccess(workspaceId, membership, task);
  const project = await getMutableProjectOrThrow(workspaceId, task.projectId);
  const projectRole = await getProjectRoleForUser(workspaceId, membership, project);
  if (!['ADMIN', 'PROJECT_MANAGER', 'TEAM_LEAD'].includes(projectRole)) {
    throw new AppError(
      'Only Team Leads, Project Managers, or Admins for this project can decide deadline extensions',
      403,
      'FORBIDDEN'
    );
  }

  if (task.deadlineExtensionRequest?.status !== 'PENDING') {
    throw new AppError(
      'There is no pending deadline extension request on this task',
      400,
      'NO_PENDING_EXTENSION'
    );
  }

  const requesterId = task.deadlineExtensionRequest.requestedBy;
  task.deadlineExtensionRequest.status = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
  task.deadlineExtensionRequest.reviewedBy = actor._id;
  task.deadlineExtensionRequest.reviewedAt = new Date();

  if (decision === 'APPROVE' && task.deadlineExtensionRequest.requestedDueDate) {
    task.dueDate = task.deadlineExtensionRequest.requestedDueDate;
  }

  await task.save();

  await recordActivity({
    workspaceId,
    projectId: task.projectId,
    taskId: task._id,
    actor,
    action: 'DEADLINE_EXTENSION_DECIDED',
    summary: `${decision === 'APPROVE' ? 'approved' : 'rejected'} deadline extension on ${task.taskKey}`,
    metadata: { decision, notes, newDueDate: task.dueDate },
  });

  await createNotification({
    workspaceId,
    recipientId: requesterId || task.assigneeId,
    actorId: actor._id,
    type: 'EXTENSION_DECISION',
    title: `Deadline extension ${decision === 'APPROVE' ? 'approved' : 'rejected'}: ${task.taskKey}`,
    message: `${actor.name} ${decision === 'APPROVE' ? 'approved' : 'declined'} the deadline change on "${task.title}"${notes ? `: ${notes}` : '.'}`,
    entityType: 'TASK',
    entityId: task._id,
    link: `projects/${task.projectId}/board?task=${task._id}`,
  });

  return task.toObject();
}

export async function escalateBlockedTask(workspaceId, membership, actor, taskId, { reason }) {
  const task = await Task.findOne({ _id: taskId, workspaceId });
  if (!task) {
    throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
  }

  await assertTaskAccess(workspaceId, membership, task);
  const project = await getMutableProjectOrThrow(workspaceId, task.projectId);

  task.status = 'BLOCKED';
  task.blockedReason = reason;
  await task.save();

  await recordActivity({
    workspaceId,
    projectId: task.projectId,
    taskId: task._id,
    actor,
    action: 'TASK_BLOCKED',
    summary: `escalated blocked task ${task.taskKey}: ${reason}`,
    metadata: { reason },
  });

  await notifyMany({
    workspaceId,
    recipientIds: [project.managerId, ...(project.teamLeadIds || [])],
    actorId: actor._id,
    type: 'ESCALATION',
    title: `Blocked task escalated: ${task.taskKey}`,
    message: `${actor.name} escalated "${task.title}": ${reason}`,
    entityType: 'TASK',
    entityId: task._id,
    link: `projects/${task.projectId}/board?task=${task._id}`,
  });

  return task.toObject();
}

export async function deleteTask(workspaceId, membership, taskId) {
  const task = await Task.findOne({ _id: taskId, workspaceId });
  if (!task) {
    throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
  }

  await assertTaskAccess(workspaceId, membership, task);
  const project = await Project.findOne({ _id: task.projectId, workspaceId }).lean();
  const projectRole = project
    ? await getProjectRoleForUser(workspaceId, membership, project)
    : membership.role;

  const isReporter = task.reporterId.toString() === membership.userId.toString();
  const isPrivileged =
    membership.role === 'ADMIN' || projectRole === 'PROJECT_MANAGER';

  if (!isPrivileged && !isReporter) {
    throw new AppError(
      'Only admins, project managers, or the task reporter can delete this task',
      403,
      'FORBIDDEN'
    );
  }

  const taskAttachments = await Attachment.find({ workspaceId, taskId: task._id })
    .select('_id workspaceId storageDriver storageKey storedName')
    .lean();

  await withOptionalTransaction(async (session) => {
    const opt = session ? { session } : undefined;
    await Promise.all([
      Comment.deleteMany({ workspaceId, taskId: task._id }, opt),
      Attachment.deleteMany({ workspaceId, taskId: task._id }, opt),
      Activity.deleteMany({ workspaceId, taskId: task._id }, opt),
      Task.updateMany(
        { workspaceId, parentTaskId: task._id },
        { $set: { parentTaskId: null } },
        opt
      ),
      Task.updateMany(
        { workspaceId },
        { $pull: { dependencies: task._id } },
        opt
      ),
      Task.deleteOne({ _id: task._id, workspaceId }, opt),
    ]);
  });

  for (let i = 0; i < taskAttachments.length; i += 250) {
    await deleteManyAttachmentObjects(taskAttachments.slice(i, i + 250));
  }

  return { deleted: true };
}
