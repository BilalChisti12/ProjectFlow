import mongoose from 'mongoose';
import { withOptionalTransaction } from '../config/db.js';
import { TASK_STATUSES } from '../constants/enums.js';
import { Activity } from '../models/Activity.js';
import { Announcement } from '../models/Announcement.js';
import { Attachment } from '../models/Attachment.js';
import { Comment } from '../models/Comment.js';
import { Milestone } from '../models/Milestone.js';
import { Project } from '../models/Project.js';
import { ResourceRequest } from '../models/ResourceRequest.js';
import { Task } from '../models/Task.js';
import { Team } from '../models/Team.js';
import { WorkspaceMember } from '../models/WorkspaceMember.js';
import { AppError } from '../utils/AppError.js';
import { escapeRegex } from '../utils/escapeRegex.js';
import {
  assertProjectRole,
  buildAccessibleProjectFilter,
  getProjectRoleForUser,
  getUserTeamSets,
  resolveProjectRole,
} from './access.service.js';
import { recordActivity } from './activity.service.js';
import { notifyMany } from './notification.service.js';
import { deleteManyAttachmentObjects } from './storage.service.js';

const USER_PUBLIC_FIELDS = '_id name email jobTitle department avatarColor';

function emptyTaskCounts() {
  return {
    total: 0,
    BACKLOG: 0,
    TODO: 0,
    IN_PROGRESS: 0,
    IN_REVIEW: 0,
    CHANGES_REQUESTED: 0,
    COMPLETED: 0,
    BLOCKED: 0,
    overdue: 0,
  };
}

export function computeProjectHealth({ project, counts, milestoneStats = { total: 0, completed: 0, overdue: 0 } }) {
  const totalTasks = counts.total || 0;
  const completedTasks = counts.COMPLETED || 0;
  const overdueTasks = counts.overdue || 0;
  const blockedTasks = counts.BLOCKED || 0;

  let progress = 0;
  if (totalTasks > 0) {
    progress = Math.round((completedTasks / totalTasks) * 100);
  } else if (milestoneStats.total > 0) {
    progress = Math.round((milestoneStats.completed / milestoneStats.total) * 100);
  } else if (project.status === 'COMPLETED') {
    progress = 100;
  }

  if (project.status === 'COMPLETED') {
    return { progress: totalTasks > 0 ? progress : 100, health: 'COMPLETED' };
  }

  const effectiveEnd = project.endDate || project.deadline;
  const now = Date.now();
  const isPastDeadline = Boolean(
    effectiveEnd &&
      new Date(effectiveEnd).getTime() < now &&
      (totalTasks === 0 || completedTasks < totalTasks)
  );

  if (isPastDeadline || (totalTasks > 0 && overdueTasks / totalTasks >= 0.3)) {
    return { progress, health: 'DELAYED' };
  }

  const daysUntilDeadline = effectiveEnd
    ? (new Date(effectiveEnd).getTime() - now) / (24 * 60 * 60 * 1000)
    : null;

  if (
    overdueTasks > 0 ||
    blockedTasks > 0 ||
    milestoneStats.overdue > 0 ||
    (daysUntilDeadline !== null && daysUntilDeadline <= 5 && progress < 70)
  ) {
    return { progress, health: 'AT_RISK' };
  }

  return { progress, health: 'ON_TRACK' };
}

async function validateProjectRelations(workspaceId, { managerId, teamIds, teamLeadIds, memberIds }) {
  if (managerId) {
    const pm = await WorkspaceMember.findOne({
      workspaceId,
      userId: managerId,
      status: { $nin: ['REMOVED', 'DEACTIVATED'] },
      isActive: { $ne: false },
    }).lean();
    if (!pm) {
      throw new AppError(
        'Assigned Project Manager must be an active member of this workspace',
        400,
        'INVALID_PROJECT_MANAGER'
      );
    }
  }

  if (teamIds && teamIds.length > 0) {
    const uniqueTeamIds = [...new Set(teamIds.map(String))];
    const count = await Team.countDocuments({ workspaceId, _id: { $in: uniqueTeamIds } });
    if (count !== uniqueTeamIds.length) {
      throw new AppError('One or more teams do not belong to this workspace', 400, 'INVALID_TEAMS');
    }
  }

  if (teamLeadIds && teamLeadIds.length > 0) {
    const uniqueLeadIds = [...new Set(teamLeadIds.map(String))];
    const count = await WorkspaceMember.countDocuments({
      workspaceId,
      userId: { $in: uniqueLeadIds },
      status: { $nin: ['REMOVED', 'DEACTIVATED'] },
      isActive: { $ne: false },
    });
    if (count !== uniqueLeadIds.length) {
      throw new AppError(
        'All assigned Team Leads must be active workspace members',
        400,
        'INVALID_TEAM_LEADS'
      );
    }
  }

  if (memberIds && memberIds.length > 0) {
    const uniqueMemberIds = [...new Set(memberIds.map(String))];
    const count = await WorkspaceMember.countDocuments({
      workspaceId,
      userId: { $in: uniqueMemberIds },
      status: { $nin: ['REMOVED', 'DEACTIVATED'] },
      isActive: { $ne: false },
    });
    if (count !== uniqueMemberIds.length) {
      throw new AppError('All project members must be active workspace members', 400, 'INVALID_MEMBERS');
    }
  }
}

export async function listProjects(workspaceId, membership, { status, priority, q, page = 1, limit = 20 }) {
  const [accessFilter, teamSets] = await Promise.all([
    buildAccessibleProjectFilter(workspaceId, membership),
    membership.role === 'ADMIN' ? Promise.resolve(null) : getUserTeamSets(workspaceId, membership.userId),
  ]);
  const andFilters = [accessFilter];

  if (status) andFilters.push({ status });
  if (priority) andFilters.push({ priority });
  if (q) {
    const regex = new RegExp(escapeRegex(q), 'i');
    andFilters.push({ $or: [{ name: regex }, { key: regex }, { clientName: regex }] });
  }

  const finalFilter = andFilters.length === 1 ? andFilters[0] : { $and: andFilters };
  const skip = (page - 1) * limit;

  const [projects, total] = await Promise.all([
    Project.find(finalFilter)
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('managerId', USER_PUBLIC_FIELDS)
      .populate('teamLeadIds', USER_PUBLIC_FIELDS)
      .populate('memberIds', USER_PUBLIC_FIELDS)
      .populate('teamIds', '_id name department')
      .lean(),
    Project.countDocuments(finalFilter),
  ]);

  const projectIds = projects.map((p) => p._id);
  const countMap = new Map();
  const milestoneMap = new Map();

  if (projectIds.length > 0) {
    const now = new Date();
    const [aggregated, overdueAgg, milestoneAgg] = await Promise.all([
      Task.aggregate([
        {
          $match: {
            workspaceId: new mongoose.Types.ObjectId(workspaceId),
            projectId: { $in: projectIds },
          },
        },
        {
          $group: {
            _id: { projectId: '$projectId', status: '$status' },
            count: { $sum: 1 },
          },
        },
      ]),
      Task.aggregate([
        {
          $match: {
            workspaceId: new mongoose.Types.ObjectId(workspaceId),
            projectId: { $in: projectIds },
            status: { $ne: 'COMPLETED' },
            dueDate: { $lt: now },
          },
        },
        { $group: { _id: '$projectId', count: { $sum: 1 } } },
      ]),
      Milestone.aggregate([
        {
          $match: {
            workspaceId: new mongoose.Types.ObjectId(workspaceId),
            projectId: { $in: projectIds },
          },
        },
        {
          $group: {
            _id: { projectId: '$projectId', status: '$status' },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    for (const row of aggregated) {
      const pid = row._id.projectId.toString();
      const entry = countMap.get(pid) || emptyTaskCounts();
      if (TASK_STATUSES.includes(row._id.status)) {
        entry[row._id.status] = row.count;
      }
      entry.total += row.count;
      countMap.set(pid, entry);
    }

    for (const row of overdueAgg) {
      const pid = row._id.toString();
      const entry = countMap.get(pid) || emptyTaskCounts();
      entry.overdue = row.count;
      countMap.set(pid, entry);
    }

    for (const row of milestoneAgg) {
      const pid = row._id.projectId.toString();
      const entry = milestoneMap.get(pid) || { total: 0, completed: 0, overdue: 0 };
      entry.total += row.count;
      if (row._id.status === 'COMPLETED') entry.completed += row.count;
      milestoneMap.set(pid, entry);
    }
  }

  const data = projects.map((project) => {
    const pid = project._id.toString();
    const counts = countMap.get(pid) || emptyTaskCounts();
    const mStats = milestoneMap.get(pid) || { total: 0, completed: 0, overdue: 0 };
    const { progress, health } = computeProjectHealth({
      project,
      counts,
      milestoneStats: mStats,
    });

    const myProjectRole =
      resolveProjectRole({ membership, project, teamSets }) || 'MEMBER';

    return {
      ...project,
      myProjectRole,
      taskCounts: counts,
      milestoneCounts: mStats,
      progress,
      health,
    };
  });

  return {
    data,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

function idsDiffer(existingIds = [], nextIds = []) {
  const prev = new Set((existingIds || []).map(String));
  const next = new Set((nextIds || []).map(String));
  if (prev.size !== next.size) return true;
  for (const id of next) {
    if (!prev.has(id)) return true;
  }
  return false;
}

async function notifyProjectRoleAssignments({
  workspaceId,
  project,
  actor,
  managerId = null,
  teamLeadIds = [],
  memberIds = [],
}) {
  const notified = new Set();

  if (managerId) {
    const mid = String(managerId);
    notified.add(mid);
    await notifyMany({
      workspaceId,
      recipientIds: [mid],
      actorId: actor._id,
      type: 'PROJECT_ASSIGNED',
      title: `Assigned as Project Manager: ${project.key}`,
      message: `${actor.name} assigned you as Project Manager on ${project.name} (${project.key}).`,
      entityType: 'PROJECT',
      entityId: project._id,
      link: `projects/${project._id}`,
    });
  }

  const leadsToNotify = teamLeadIds.map(String).filter((id) => !notified.has(id));
  if (leadsToNotify.length > 0) {
    leadsToNotify.forEach((id) => notified.add(id));
    await notifyMany({
      workspaceId,
      recipientIds: leadsToNotify,
      actorId: actor._id,
      type: 'PROJECT_ASSIGNED',
      title: `Assigned as Team Lead: ${project.key}`,
      message: `${actor.name} assigned you as Team Lead on ${project.name} (${project.key}).`,
      entityType: 'PROJECT',
      entityId: project._id,
      link: `projects/${project._id}`,
    });
  }

  const membersToNotify = memberIds.map(String).filter((id) => !notified.has(id));
  if (membersToNotify.length > 0) {
    await notifyMany({
      workspaceId,
      recipientIds: membersToNotify,
      actorId: actor._id,
      type: 'PROJECT_ASSIGNED',
      title: `Assigned to project: ${project.key}`,
      message: `${actor.name} assigned you as a team member on ${project.name} (${project.key}).`,
      entityType: 'PROJECT',
      entityId: project._id,
      link: `projects/${project._id}`,
    });
  }
}

export async function createProject(workspaceId, membership, actor, payload) {
  const existing = await Project.exists({ workspaceId, key: payload.key });
  if (existing) {
    throw new AppError(
      `Project key "${payload.key}" already exists in this workspace`,
      409,
      'PROJECT_KEY_EXISTS'
    );
  }

  if (membership.role !== 'ADMIN') {
    throw new AppError(
      'Only Workspace Admins can create projects and assign project roles',
      403,
      'FORBIDDEN'
    );
  }

  const resolvedManagerId =
    payload.managerId !== undefined ? payload.managerId : actor._id;

  await validateProjectRelations(workspaceId, {
    managerId: resolvedManagerId,
    teamIds: payload.teamIds,
    teamLeadIds: payload.teamLeadIds,
    memberIds: payload.memberIds,
  });

  const effectiveEnd = payload.endDate ?? payload.deadline ?? null;
  const teamIds = [...new Set((payload.teamIds || []).map(String))];
  const teamLeadIds = [...new Set((payload.teamLeadIds || []).map(String))];
  const memberIds = [...new Set((payload.memberIds || []).map(String))];

  const project = await Project.create({
    workspaceId,
    name: payload.name,
    clientName: payload.clientName || '',
    key: payload.key,
    description: payload.description || '',
    objectives: payload.objectives || [],
    status: payload.status || 'ACTIVE',
    priority: payload.priority || 'MEDIUM',
    managerId: resolvedManagerId,
    teamIds,
    teamLeadIds,
    memberIds,
    startDate: payload.startDate ?? null,
    endDate: effectiveEnd,
    deadline: effectiveEnd,
    createdBy: actor._id,
  });

  await recordActivity({
    workspaceId,
    projectId: project._id,
    actor,
    action: 'PROJECT_CREATED',
    summary: `created project ${project.key} (${project.name})${project.clientName ? ` for ${project.clientName}` : ''}`,
    metadata: { key: project.key, name: project.name, clientName: project.clientName },
  });

  await notifyProjectRoleAssignments({
    workspaceId,
    project,
    actor,
    managerId: resolvedManagerId,
    teamLeadIds,
    memberIds,
  });

  const populated = await Project.findById(project._id)
    .populate('managerId', USER_PUBLIC_FIELDS)
    .populate('teamLeadIds', USER_PUBLIC_FIELDS)
    .populate('memberIds', USER_PUBLIC_FIELDS)
    .populate('teamIds', '_id name department')
    .lean();

  return {
    ...populated,
    myProjectRole: 'ADMIN',
    taskCounts: emptyTaskCounts(),
    progress: 0,
    health: project.status === 'COMPLETED' ? 'COMPLETED' : 'ON_TRACK',
  };
}

export async function getProject(workspaceId, membership, projectId) {
  await assertProjectRole(workspaceId, membership, projectId);

  const project = await Project.findOne({ _id: projectId, workspaceId })
    .populate('managerId', USER_PUBLIC_FIELDS)
    .populate('teamLeadIds', USER_PUBLIC_FIELDS)
    .populate('memberIds', USER_PUBLIC_FIELDS)
    .populate({
      path: 'teamIds',
      select: '_id name department leadId memberIds status',
      populate: [
        { path: 'leadId', select: USER_PUBLIC_FIELDS },
        { path: 'memberIds', select: USER_PUBLIC_FIELDS },
      ],
    })
    .lean();

  const now = new Date();
  const [statusRows, overdueCount, milestones, attachments, announcements, activities] =
    await Promise.all([
      Task.aggregate([
        {
          $match: {
            workspaceId: new mongoose.Types.ObjectId(workspaceId),
            projectId: project._id,
          },
        },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ]),
      Task.countDocuments({
        workspaceId,
        projectId: project._id,
        status: { $ne: 'COMPLETED' },
        dueDate: { $lt: now },
      }),
      Milestone.find({ workspaceId, projectId: project._id }).sort({ dueDate: 1 }).lean(),
      Attachment.find({ workspaceId, projectId: project._id, taskId: null })
        .sort({ createdAt: -1 })
        .populate('uploadedBy', USER_PUBLIC_FIELDS)
        .lean(),
      Announcement.find({ workspaceId, projectId: project._id })
        .sort({ createdAt: -1 })
        .limit(10)
        .populate('authorId', USER_PUBLIC_FIELDS)
        .lean(),
      Activity.find({ workspaceId, projectId: project._id })
        .sort({ createdAt: -1 })
        .limit(25)
        .lean(),
    ]);

  const stats = emptyTaskCounts();
  stats.overdue = overdueCount;

  for (const row of statusRows) {
    if (TASK_STATUSES.includes(row._id)) {
      stats[row._id] = row.count;
    }
    stats.total += row.count;
  }

  const milestoneStats = {
    total: milestones.length,
    completed: milestones.filter((m) => m.status === 'COMPLETED').length,
    overdue: milestones.filter(
      (m) => m.status !== 'COMPLETED' && new Date(m.dueDate).getTime() < now.getTime()
    ).length,
  };

  const { progress, health } = computeProjectHealth({
    project,
    counts: stats,
    milestoneStats,
  });

  const myProjectRole = await getProjectRoleForUser(workspaceId, membership, project);

  return {
    project: { ...project, myProjectRole, progress, health },
    stats,
    milestoneStats,
    progress,
    health,
    milestones,
    attachments,
    announcements,
    activities,
  };
}

export async function updateProject(workspaceId, membership, actor, projectId, updates) {
  const { project: existing, projectRole } = await assertProjectRole(
    workspaceId,
    membership,
    projectId,
    ['ADMIN', 'PROJECT_MANAGER']
  );

  const isChangingManager =
    updates.managerId !== undefined &&
    String(updates.managerId || '') !== String(existing.managerId || '');
  const isChangingTeams =
    updates.teamIds !== undefined && idsDiffer(existing.teamIds, updates.teamIds);
  const isChangingLeads =
    updates.teamLeadIds !== undefined &&
    idsDiffer(existing.teamLeadIds, updates.teamLeadIds);
  const isChangingMembers =
    updates.memberIds !== undefined && idsDiffer(existing.memberIds, updates.memberIds);

  if (
    membership.role !== 'ADMIN' &&
    (isChangingManager || isChangingTeams || isChangingLeads || isChangingMembers)
  ) {
    throw new AppError(
      'Only Workspace Admins can assign or change project managers, team leads, teams, or team members',
      403,
      'FORBIDDEN'
    );
  }

  await validateProjectRelations(workspaceId, {
    managerId: updates.managerId,
    teamIds: updates.teamIds,
    teamLeadIds: updates.teamLeadIds,
    memberIds: updates.memberIds,
  });

  const nextStartDate =
    updates.startDate !== undefined ? updates.startDate : existing.startDate;
  const resolvedEndInput =
    updates.endDate !== undefined ? updates.endDate : updates.deadline;
  const nextEndDate =
    resolvedEndInput !== undefined
      ? resolvedEndInput
      : (existing.endDate ?? existing.deadline);
  if (nextStartDate && nextEndDate && new Date(nextEndDate) < new Date(nextStartDate)) {
    throw new AppError(
      'End date / deadline cannot precede start date',
      400,
      'INVALID_DATES'
    );
  }

  const allowed = {};
  if (updates.name !== undefined) allowed.name = updates.name;
  if (updates.clientName !== undefined) allowed.clientName = updates.clientName;
  if (updates.description !== undefined) allowed.description = updates.description;
  if (updates.objectives !== undefined) allowed.objectives = updates.objectives;
  if (updates.status !== undefined) allowed.status = updates.status;
  if (updates.priority !== undefined) allowed.priority = updates.priority;
  if (updates.managerId !== undefined) allowed.managerId = updates.managerId;
  if (updates.teamIds !== undefined) {
    allowed.teamIds = [...new Set(updates.teamIds.map(String))];
  }
  if (updates.teamLeadIds !== undefined) {
    allowed.teamLeadIds = [...new Set(updates.teamLeadIds.map(String))];
  }
  if (updates.memberIds !== undefined) {
    allowed.memberIds = [...new Set(updates.memberIds.map(String))];
  }
  if (updates.startDate !== undefined) allowed.startDate = updates.startDate;
  if (updates.endDate !== undefined || updates.deadline !== undefined) {
    const resolvedEnd = updates.endDate !== undefined ? updates.endDate : updates.deadline;
    allowed.endDate = resolvedEnd;
    allowed.deadline = resolvedEnd;
  }

  const project = await Project.findOneAndUpdate(
    { _id: projectId, workspaceId },
    { $set: allowed },
    { new: true, runValidators: true }
  )
    .populate('managerId', USER_PUBLIC_FIELDS)
    .populate('teamLeadIds', USER_PUBLIC_FIELDS)
    .populate('memberIds', USER_PUBLIC_FIELDS)
    .populate('teamIds', '_id name department')
    .lean();

  if (!project) {
    throw new AppError('Project not found', 404, 'PROJECT_NOT_FOUND');
  }

  let action = 'PROJECT_UPDATED';
  let summary = `updated project ${project.key}`;
  if (updates.status === 'COMPLETED' && existing.status !== 'COMPLETED') {
    action = 'PROJECT_COMPLETED';
    summary = `marked project ${project.key} as COMPLETED`;
  } else if (isChangingManager) {
    action = 'PROJECT_MANAGER_ASSIGNED';
    summary = `assigned Project Manager on ${project.key}`;
  } else if (isChangingLeads) {
    action = 'TEAM_LEAD_ASSIGNED';
    summary = `updated Team Lead assignments on ${project.key}`;
  } else if (updates.status) {
    summary = `updated project ${project.key} status to ${updates.status}`;
  }

  await recordActivity({
    workspaceId,
    projectId: project._id,
    actor,
    action,
    summary,
    metadata: allowed,
  });

  const prevLeadSet = new Set((existing.teamLeadIds || []).map(String));
  const prevMemberSet = new Set((existing.memberIds || []).map(String));

  await notifyProjectRoleAssignments({
    workspaceId,
    project,
    actor,
    managerId: isChangingManager && updates.managerId ? updates.managerId : null,
    teamLeadIds: updates.teamLeadIds
      ? updates.teamLeadIds.filter((id) => !prevLeadSet.has(String(id)))
      : [],
    memberIds: updates.memberIds
      ? updates.memberIds.filter((id) => !prevMemberSet.has(String(id)))
      : [],
  });

  return { ...project, myProjectRole: projectRole };
}

export async function deleteProject(workspaceId, membership, projectId) {
  if (membership.role !== 'ADMIN') {
    throw new AppError('Only Workspace Admins can delete projects', 403, 'FORBIDDEN');
  }
  await assertProjectRole(workspaceId, membership, projectId);

  const attachmentsToDelete = [];
  await withOptionalTransaction(async (session) => {
    const deleted = await Project.findOneAndDelete({
      _id: projectId,
      workspaceId,
    })
      .session(session)
      .lean();

    if (!deleted) {
      throw new AppError('Project not found', 404, 'PROJECT_NOT_FOUND');
    }

    const attList = await Attachment.find({ workspaceId, projectId })
      .select('_id workspaceId storageDriver storageKey storedName')
      .session(session)
      .lean();
    attachmentsToDelete.push(...attList);

    const opt = session ? { session } : undefined;
    await Promise.all([
      Attachment.deleteMany({ workspaceId, projectId }, opt),
      Milestone.deleteMany({ workspaceId, projectId }, opt),
      Announcement.deleteMany({ workspaceId, projectId }, opt),
      ResourceRequest.deleteMany({ workspaceId, projectId }, opt),
      Comment.deleteMany({ workspaceId, projectId }, opt),
      Task.deleteMany({ workspaceId, projectId }, opt),
      Activity.deleteMany({ workspaceId, projectId }, opt),
    ]);
  });

  for (let i = 0; i < attachmentsToDelete.length; i += 250) {
    await deleteManyAttachmentObjects(attachmentsToDelete.slice(i, i + 250));
  }

  return { deleted: true };
}
