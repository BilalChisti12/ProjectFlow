import mongoose from 'mongoose';
import { Project } from '../models/Project.js';
import { Task } from '../models/Task.js';
import { Team } from '../models/Team.js';
import { AppError } from '../utils/AppError.js';

function toObjectId(id) {
  return id instanceof mongoose.Types.ObjectId
    ? id
    : new mongoose.Types.ObjectId(String(id));
}

async function getTaskProjectIds(workspaceId, userId) {
  const wsOid = toObjectId(workspaceId);
  const userOid = toObjectId(userId);
  const rows = await Task.aggregate([
    {
      $match: {
        workspaceId: wsOid,
        $or: [{ assigneeId: userOid }, { reporterId: userOid }],
      },
    },
    { $group: { _id: '$projectId' } },
  ]);
  return rows.map((row) => row._id).filter(Boolean);
}

export async function getUserTeamSets(workspaceId, userId) {
  const [ledTeams, memberTeams] = await Promise.all([
    Team.find({ workspaceId, leadId: userId, status: { $ne: 'ARCHIVED' } })
      .select('_id memberIds')
      .lean(),
    Team.find({ workspaceId, memberIds: userId, status: { $ne: 'ARCHIVED' } })
      .select('_id')
      .lean(),
  ]);

  const ledTeamIds = ledTeams.map((t) => t._id);
  const memberTeamIds = memberTeams.map((t) => t._id);
  const ledMemberIdSet = new Set();

  for (const team of ledTeams) {
    for (const mid of team.memberIds || []) {
      ledMemberIdSet.add(mid.toString());
    }
  }

  return {
    ledTeamIds,
    memberTeamIds,
    allTeamIds: [...new Set([...ledTeamIds, ...memberTeamIds].map(String))],
    ledMemberIds: [...ledMemberIdSet],
  };
}

function refId(val) {
  return String(val?._id || val || '');
}

/**
 * Determine a user's effective role strictly with respect to a particular project.
 */
export function resolveProjectRole({ membership, project, teamSets = null }) {
  if (!membership || !project) return null;
  if (membership.role === 'ADMIN') return 'ADMIN';

  const uid = String(membership.userId);
  if (refId(project.managerId) === uid) {
    return 'PROJECT_MANAGER';
  }

  const isExplicitLead = (project.teamLeadIds || []).some((id) => refId(id) === uid);
  const projectTeamSet = new Set((project.teamIds || []).map(refId));
  const leadsProjectTeam = (teamSets?.ledTeamIds || []).some((id) =>
    projectTeamSet.has(String(id))
  );

  if (isExplicitLead || leadsProjectTeam) {
    return 'TEAM_LEAD';
  }

  const isExplicitMember = (project.memberIds || []).some((id) => refId(id) === uid);
  const inProjectTeam = (teamSets?.memberTeamIds || []).some((id) =>
    projectTeamSet.has(String(id))
  );

  if (isExplicitMember || inProjectTeam) {
    return 'MEMBER';
  }

  return null;
}

export async function getProjectRoleForUser(
  workspaceId,
  membership,
  project,
  existingTeamSets = null
) {
  if (!project || String(project.workspaceId) !== String(workspaceId)) return null;
  if (membership.role === 'ADMIN') return 'ADMIN';

  const teamSets =
    existingTeamSets || (await getUserTeamSets(workspaceId, membership.userId));
  const directRole = resolveProjectRole({ membership, project, teamSets });
  if (directRole) return directRole;

  const hasTaskInProject = await Task.exists({
    workspaceId,
    projectId: project._id,
    $or: [{ assigneeId: membership.userId }, { reporterId: membership.userId }],
  });

  return hasTaskInProject ? 'MEMBER' : null;
}

export async function getWorkspaceProjectCapabilities(workspaceId, membership) {
  if (membership.role === 'ADMIN') {
    return {
      highestRole: 'ADMIN',
      isAdmin: true,
      managedProjectIds: [],
      ledProjectIds: [],
      memberProjectIds: [],
      ledTeamIds: [],
      memberTeamIds: [],
      allTeamIds: [],
      ledMemberIds: [],
    };
  }

  const [teamSets, taskProjectIds] = await Promise.all([
    getUserTeamSets(workspaceId, membership.userId),
    getTaskProjectIds(workspaceId, membership.userId),
  ]);

  const projects = await Project.find({
    workspaceId,
    $or: [
      { managerId: membership.userId },
      { teamLeadIds: membership.userId },
      { memberIds: membership.userId },
      ...(teamSets.allTeamIds.length > 0 ? [{ teamIds: { $in: teamSets.allTeamIds } }] : []),
      ...(taskProjectIds.length > 0 ? [{ _id: { $in: taskProjectIds } }] : []),
    ],
  })
    .select('_id managerId teamLeadIds memberIds teamIds')
    .lean();

  const managedProjectIds = [];
  const ledProjectIds = [];
  const memberProjectIds = [];

  for (const project of projects) {
    const projectRole = resolveProjectRole({ membership, project, teamSets });
    if (projectRole === 'PROJECT_MANAGER') managedProjectIds.push(project._id);
    else if (projectRole === 'TEAM_LEAD') ledProjectIds.push(project._id);
    else memberProjectIds.push(project._id);
  }

  let highestRole = 'MEMBER';
  if (managedProjectIds.length > 0) highestRole = 'PROJECT_MANAGER';
  else if (ledProjectIds.length > 0 || teamSets.ledTeamIds.length > 0) {
    highestRole = 'TEAM_LEAD';
  }

  return {
    highestRole,
    isAdmin: false,
    managedProjectIds,
    ledProjectIds,
    memberProjectIds,
    ...teamSets,
  };
}

export async function buildAccessibleProjectFilter(workspaceId, membership) {
  if (membership.role === 'ADMIN') {
    return { workspaceId };
  }

  const { userId } = membership;
  const [{ allTeamIds }, taskProjectIds] = await Promise.all([
    getUserTeamSets(workspaceId, userId),
    getTaskProjectIds(workspaceId, userId),
  ]);

  return {
    workspaceId,
    $or: [
      { managerId: userId },
      { teamLeadIds: userId },
      { memberIds: userId },
      ...(allTeamIds.length > 0 ? [{ teamIds: { $in: allTeamIds } }] : []),
      ...(taskProjectIds.length > 0 ? [{ _id: { $in: taskProjectIds } }] : []),
    ],
  };
}

export async function canAccessProject(workspaceId, membership, project) {
  const role = await getProjectRoleForUser(workspaceId, membership, project);
  return Boolean(role);
}

export async function assertProjectAccess(workspaceId, membership, projectId) {
  const project = await Project.findOne({ _id: projectId, workspaceId }).lean();
  if (!project) {
    throw new AppError('Project not found', 404, 'PROJECT_NOT_FOUND');
  }

  const projectRole = await getProjectRoleForUser(workspaceId, membership, project);
  if (!projectRole) {
    throw new AppError('You do not have access to this project', 403, 'FORBIDDEN');
  }

  return project;
}

export async function assertProjectRole(
  workspaceId,
  membership,
  projectId,
  allowedProjectRoles
) {
  const project = await Project.findOne({ _id: projectId, workspaceId }).lean();
  if (!project) {
    throw new AppError('Project not found', 404, 'PROJECT_NOT_FOUND');
  }

  const projectRole = await getProjectRoleForUser(workspaceId, membership, project);
  if (!projectRole) {
    throw new AppError('You do not have access to this project', 403, 'FORBIDDEN');
  }

  if (allowedProjectRoles && !allowedProjectRoles.includes(projectRole)) {
    throw new AppError(
      'You do not have permission to perform this action on this project',
      403,
      'FORBIDDEN'
    );
  }

  return { project, projectRole };
}

export async function canAccessTeam(workspaceId, membership, team) {
  if (!team) return false;
  if (String(team.workspaceId) !== String(workspaceId)) return false;

  const { role, userId } = membership;
  const uid = String(userId);

  if (role === 'ADMIN') return true;
  if (String(team.leadId || '') === uid) return true;
  if ((team.memberIds || []).some((id) => String(id) === uid)) return true;

  const projectAccess = await Project.exists({
    workspaceId,
    teamIds: team._id,
    $or: [{ managerId: userId }, { teamLeadIds: userId }],
  });

  return Boolean(projectAccess);
}

export async function assertTaskAccess(workspaceId, membership, task) {
  if (!task || String(task.workspaceId) !== String(workspaceId)) {
    throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
  }

  const { role, userId } = membership;
  const uid = String(userId);

  if (role === 'ADMIN') return true;

  const project = await Project.findOne({ _id: task.projectId, workspaceId }).lean();
  if (!project) {
    throw new AppError('Project not found', 404, 'PROJECT_NOT_FOUND');
  }

  const teamSets = await getUserTeamSets(workspaceId, userId);
  const projectRole = resolveProjectRole({ membership, project, teamSets });

  if (projectRole === 'PROJECT_MANAGER') {
    return true;
  }

  const isOwnTask =
    String(task.assigneeId || '') === uid || String(task.reporterId || '') === uid;

  if (projectRole === 'TEAM_LEAD') {
    const inLedTeam =
      task.teamId && teamSets.ledTeamIds.some((id) => String(id) === String(task.teamId));
    const assignedToTeamMember =
      task.assigneeId && teamSets.ledMemberIds.includes(String(task.assigneeId));
    const isExplicitProjectLead = (project.teamLeadIds || []).some(
      (id) => String(id) === uid
    );

    if (inLedTeam || assignedToTeamMember || isExplicitProjectLead || isOwnTask) {
      return true;
    }

    throw new AppError('You do not have access to this task', 403, 'FORBIDDEN');
  }

  if (!isOwnTask) {
    throw new AppError(
      'Team members can only access their own assigned or reported tasks',
      403,
      'FORBIDDEN'
    );
  }

  return true;
}
