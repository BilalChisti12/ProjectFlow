import mongoose from 'mongoose';
import { Project } from '../models/Project.js';
import { Task } from '../models/Task.js';
import { Team } from '../models/Team.js';
import { WorkspaceMember } from '../models/WorkspaceMember.js';
import { AppError } from '../utils/AppError.js';
import { canAccessTeam, getUserTeamSets } from './access.service.js';
import { recordActivity } from './activity.service.js';
import { createNotification } from './notification.service.js';

const USER_PUBLIC_FIELDS = '_id name email jobTitle department avatarColor';

async function validateTeamUsers(workspaceId, leadId, memberIds = []) {
  const uniqueMemberIds = [...new Set((memberIds || []).filter(Boolean).map(String))];

  if (leadId) {
    const leadMembership = await WorkspaceMember.findOne({
      workspaceId,
      userId: leadId,
      status: { $nin: ['REMOVED', 'DEACTIVATED'] },
      isActive: { $ne: false },
    }).lean();
    if (!leadMembership) {
      throw new AppError(
        'Team Lead must be an active member of this workspace',
        400,
        'INVALID_TEAM_LEAD'
      );
    }
  }

  if (uniqueMemberIds.length > 0) {
    const validCount = await WorkspaceMember.countDocuments({
      workspaceId,
      userId: { $in: uniqueMemberIds },
      status: { $nin: ['REMOVED', 'DEACTIVATED'] },
      isActive: { $ne: false },
    });
    if (validCount !== uniqueMemberIds.length) {
      throw new AppError(
        'All team members must be active workspace members',
        400,
        'INVALID_TEAM_MEMBERS'
      );
    }
  }

  return uniqueMemberIds;
}

export async function listTeams(workspaceId, membership, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
  const skip = (page - 1) * limit;

  const filter = { workspaceId };
  if (query.status) filter.status = query.status;

  if (membership.role !== 'ADMIN') {
    const [teamSets, scopedProjects] = await Promise.all([
      getUserTeamSets(workspaceId, membership.userId),
      Project.find({
        workspaceId,
        $or: [
          { managerId: membership.userId },
          { teamLeadIds: membership.userId },
        ],
      })
        .select('teamIds')
        .lean(),
    ]);
    const projectTeamIds = scopedProjects.flatMap((p) => p.teamIds || []);
    filter.$or = [
      { leadId: membership.userId },
      { memberIds: membership.userId },
      ...(teamSets.allTeamIds.length > 0 ? [{ _id: { $in: teamSets.allTeamIds } }] : []),
      ...(projectTeamIds.length > 0 ? [{ _id: { $in: projectTeamIds } }] : []),
    ];
  }

  const [teams, total] = await Promise.all([
    Team.find(filter)
      .sort({ name: 1, _id: 1 })
      .skip(skip)
      .limit(limit)
      .populate('leadId', USER_PUBLIC_FIELDS)
      .populate('memberIds', USER_PUBLIC_FIELDS)
      .lean(),
    Team.countDocuments(filter),
  ]);

  const teamIds = teams.map((t) => t._id);
  const taskCounts = new Map();

  if (teamIds.length > 0) {
    const stats = await Task.aggregate([
      {
        $match: {
          workspaceId: new mongoose.Types.ObjectId(workspaceId),
          teamId: { $in: teamIds },
        },
      },
      {
        $group: {
          _id: { teamId: '$teamId', status: '$status' },
          count: { $sum: 1 },
        },
      },
    ]);

    for (const row of stats) {
      const tid = String(row._id.teamId);
      const curr = taskCounts.get(tid) || { total: 0, completed: 0, active: 0 };
      curr.total += row.count;
      if (row._id.status === 'COMPLETED') curr.completed += row.count;
      else curr.active += row.count;
      taskCounts.set(tid, curr);
    }
  }

  return {
    teams: teams.map((team) => ({
      ...team,
      memberCount: (team.memberIds || []).length,
      taskStats: taskCounts.get(String(team._id)) || { total: 0, completed: 0, active: 0 },
    })),
    meta: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function createTeam(workspaceId, actor, payload) {
  const existing = await Team.exists({ workspaceId, name: payload.name });
  if (existing) {
    throw new AppError('A team with this name already exists', 409, 'TEAM_NAME_EXISTS');
  }

  const memberIds = await validateTeamUsers(workspaceId, payload.leadId, payload.memberIds);

  const team = await Team.create({
    workspaceId,
    name: payload.name,
    description: payload.description || '',
    department: payload.department || '',
    leadId: payload.leadId || null,
    memberIds,
    createdBy: actor._id,
  });

  await recordActivity({
    workspaceId,
    actor,
    action: 'TEAM_CREATED',
    summary: `created team ${team.name}`,
    metadata: { teamId: team._id, name: team.name },
  });

  if (team.leadId) {
    await createNotification({
      workspaceId,
      recipientId: team.leadId,
      actorId: actor._id,
      type: 'PROJECT_ASSIGNED',
      title: `Assigned as Team Lead for ${team.name}`,
      message: `${actor.name} assigned you as Team Lead of ${team.name}.`,
      entityType: 'TEAM',
      entityId: team._id,
      link: 'teams',
    });
  }

  return Team.findById(team._id)
    .populate('leadId', USER_PUBLIC_FIELDS)
    .populate('memberIds', USER_PUBLIC_FIELDS)
    .lean();
}

export async function getTeamDetails(workspaceId, membership, teamId) {
  const team = await Team.findOne({ _id: teamId, workspaceId })
    .populate('leadId', USER_PUBLIC_FIELDS)
    .populate('memberIds', USER_PUBLIC_FIELDS)
    .lean();

  if (!team) {
    throw new AppError('Team not found', 404, 'TEAM_NOT_FOUND');
  }

  const allowed = await canAccessTeam(workspaceId, membership, {
    ...team,
    leadId: team.leadId?._id || team.leadId,
    memberIds: (team.memberIds || []).map((m) => m._id || m),
  });
  if (!allowed) {
    throw new AppError('You do not have access to this team', 403, 'FORBIDDEN');
  }

  const participantIds = [
    ...(team.leadId?._id ? [team.leadId._id] : []),
    ...(team.memberIds || []).map((m) => m._id),
  ];

  const [projects, tasks] = await Promise.all([
    Project.find({ workspaceId, teamIds: team._id })
      .select('_id key name status priority deadline')
      .lean(),
    Task.find({
      workspaceId,
      $or: [
        { teamId: team._id },
        ...(participantIds.length > 0 ? [{ assigneeId: { $in: participantIds } }] : []),
      ],
    })
      .select('_id taskKey title status priority dueDate assigneeId')
      .lean(),
  ]);

  const now = Date.now();
  const workloadByUser = new Map();
  for (const member of team.memberIds || []) {
    workloadByUser.set(String(member._id), {
      user: member,
      total: 0,
      completed: 0,
      inProgress: 0,
      inReview: 0,
      overdue: 0,
      blocked: 0,
    });
  }

  for (const task of tasks) {
    const uid = task.assigneeId ? String(task.assigneeId) : null;
    if (!uid || !workloadByUser.has(uid)) continue;
    const entry = workloadByUser.get(uid);
    entry.total += 1;
    if (task.status === 'COMPLETED') entry.completed += 1;
    if (task.status === 'IN_PROGRESS') entry.inProgress += 1;
    if (task.status === 'IN_REVIEW') entry.inReview += 1;
    if (task.status === 'BLOCKED') entry.blocked += 1;
    if (
      task.status !== 'COMPLETED' &&
      task.dueDate &&
      new Date(task.dueDate).getTime() < now
    ) {
      entry.overdue += 1;
    }
  }

  return {
    team,
    projects,
    memberWorkloads: [...workloadByUser.values()],
    stats: {
      totalTasks: tasks.length,
      completedTasks: tasks.filter((t) => t.status === 'COMPLETED').length,
      overdueTasks: tasks.filter(
        (t) => t.status !== 'COMPLETED' && t.dueDate && new Date(t.dueDate).getTime() < now
      ).length,
      blockedTasks: tasks.filter((t) => t.status === 'BLOCKED').length,
    },
  };
}

export async function updateTeam(workspaceId, membership, actor, teamId, updates) {
  const existing = await Team.findOne({ _id: teamId, workspaceId });
  if (!existing) {
    throw new AppError('Team not found', 404, 'TEAM_NOT_FOUND');
  }

  const isLeadOrManager =
    membership.role === 'ADMIN' ||
    String(existing.leadId || '') === String(membership.userId) ||
    Boolean(
      await Project.exists({
        workspaceId,
        teamIds: existing._id,
        managerId: membership.userId,
      })
    );
  if (!isLeadOrManager) {
    throw new AppError('Only Team Leads, Project Managers, or Admins can manage team settings', 403, 'FORBIDDEN');
  }

  // Only ADMIN can rename, archive, or reassign Team Lead
  if (
    membership.role !== 'ADMIN' &&
    (updates.name !== undefined ||
      updates.leadId !== undefined ||
      updates.status !== undefined)
  ) {
    throw new AppError(
      'Only Workspace Admins can rename teams, archive teams, or change Team Leads',
      403,
      'FORBIDDEN'
    );
  }

  if (updates.name && updates.name !== existing.name) {
    const dup = await Team.exists({
      workspaceId,
      name: updates.name,
      _id: { $ne: teamId },
    });
    if (dup) {
      throw new AppError('A team with this name already exists', 409, 'TEAM_NAME_EXISTS');
    }
    existing.name = updates.name;
  }

  if (updates.description !== undefined) existing.description = updates.description;
  if (updates.department !== undefined) existing.department = updates.department;
  if (updates.status !== undefined) existing.status = updates.status;

  if (updates.leadId !== undefined || updates.memberIds !== undefined) {
    const nextLeadId = updates.leadId !== undefined ? updates.leadId : existing.leadId;
    const nextMemberIds =
      updates.memberIds !== undefined ? updates.memberIds : existing.memberIds;
    const validatedMembers = await validateTeamUsers(
      workspaceId,
      nextLeadId,
      nextMemberIds
    );
    existing.leadId = nextLeadId;
    existing.memberIds = validatedMembers;
  }

  await existing.save();

  await recordActivity({
    workspaceId,
    actor,
    action: updates.status === 'ARCHIVED' ? 'TEAM_ARCHIVED' : 'TEAM_UPDATED',
    summary: `updated team ${existing.name}`,
    metadata: { teamId: existing._id },
  });

  return Team.findById(existing._id)
    .populate('leadId', USER_PUBLIC_FIELDS)
    .populate('memberIds', USER_PUBLIC_FIELDS)
    .lean();
}

async function assertCanManageTeam(workspaceId, membership, team) {
  const uid = String(membership.userId);
  if (membership.role === 'ADMIN') return;
  if (String(team.leadId || '') === uid) return;

  const projectManage = await Project.exists({
    workspaceId,
    teamIds: team._id,
    managerId: membership.userId,
  });
  if (!projectManage) {
    throw new AppError(
      'Only Team Leads, Project Managers, or Admins can modify team members',
      403,
      'FORBIDDEN'
    );
  }
}

export async function addTeamMember(workspaceId, membership, actor, teamId, userId) {
  const team = await Team.findOne({ _id: teamId, workspaceId });
  if (!team) {
    throw new AppError('Team not found', 404, 'TEAM_NOT_FOUND');
  }

  await assertCanManageTeam(workspaceId, membership, team);

  await validateTeamUsers(workspaceId, null, [userId]);

  await Team.updateOne(
    { _id: team._id, workspaceId },
    { $addToSet: { memberIds: userId } }
  );

  await recordActivity({
    workspaceId,
    actor,
    action: 'TEAM_MEMBER_ADDED',
    summary: `added a member to team ${team.name}`,
    metadata: { teamId: team._id, userId },
  });

  return Team.findById(team._id)
    .populate('leadId', USER_PUBLIC_FIELDS)
    .populate('memberIds', USER_PUBLIC_FIELDS)
    .lean();
}

export async function removeTeamMember(workspaceId, membership, actor, teamId, userId) {
  const team = await Team.findOne({ _id: teamId, workspaceId });
  if (!team) {
    throw new AppError('Team not found', 404, 'TEAM_NOT_FOUND');
  }

  await assertCanManageTeam(workspaceId, membership, team);

  await Team.updateOne(
    { _id: team._id, workspaceId },
    { $pull: { memberIds: userId } }
  );

  await recordActivity({
    workspaceId,
    actor,
    action: 'TEAM_MEMBER_REMOVED',
    summary: `removed a member from team ${team.name}`,
    metadata: { teamId: team._id, userId },
  });

  return Team.findById(team._id)
    .populate('leadId', USER_PUBLIC_FIELDS)
    .populate('memberIds', USER_PUBLIC_FIELDS)
    .lean();
}

export async function deleteTeam(workspaceId, actor, teamId) {
  const deleted = await Team.findOneAndDelete({ _id: teamId, workspaceId }).lean();
  if (!deleted) {
    throw new AppError('Team not found', 404, 'TEAM_NOT_FOUND');
  }

  await Project.updateMany({ workspaceId }, { $pull: { teamIds: deleted._id } });
  await Task.updateMany({ workspaceId, teamId: deleted._id }, { $set: { teamId: null } });

  await recordActivity({
    workspaceId,
    actor,
    action: 'TEAM_DELETED',
    summary: `deleted team ${deleted.name}`,
    metadata: { teamId: deleted._id },
  });

  return { deleted: true };
}
