import { Project } from '../models/Project.js';
import { ResourceRequest } from '../models/ResourceRequest.js';
import { Team } from '../models/Team.js';
import { WorkspaceMember } from '../models/WorkspaceMember.js';
import { AppError } from '../utils/AppError.js';
import {
  assertProjectAccess,
  assertProjectRole,
  canAccessTeam,
  getProjectRoleForUser,
  getWorkspaceProjectCapabilities,
} from './access.service.js';
import { recordActivity } from './activity.service.js';
import { notifyMany } from './notification.service.js';

const USER_PUBLIC_FIELDS = '_id name email avatarColor';

export async function listResourceRequests(
  workspaceId,
  membership,
  { page = 1, limit = 50, status } = {}
) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
  const skip = (safePage - 1) * safeLimit;

  let filter = { workspaceId };

  if (membership.role !== 'ADMIN') {
    const caps = await getWorkspaceProjectCapabilities(workspaceId, membership);
    if (caps.managedProjectIds.length > 0) {
      filter = {
        workspaceId,
        $or: [
          { requesterId: membership.userId },
          { targetRole: 'PROJECT_MANAGER', projectId: { $in: caps.managedProjectIds } },
        ],
      };
    } else {
      filter = { workspaceId, requesterId: membership.userId };
    }
  }

  if (status) {
    filter = { ...filter, status };
  }

  const [requests, total] = await Promise.all([
    ResourceRequest.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(safeLimit)
      .populate('requesterId', USER_PUBLIC_FIELDS)
      .populate('reviewedBy', USER_PUBLIC_FIELDS)
      .populate('projectId', '_id key name')
      .populate('teamId', '_id name')
      .lean(),
    ResourceRequest.countDocuments(filter),
  ]);

  return {
    requests,
    meta: {
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

export async function createResourceRequest(
  workspaceId,
  membership,
  actor,
  { projectId = null, teamId = null, type = 'ADDITIONAL_RESOURCE', title, description }
) {
  let project = null;
  let projectRole = membership.role;
  if (projectId) {
    project = await assertProjectAccess(workspaceId, membership, projectId);
    projectRole = await getProjectRoleForUser(workspaceId, membership, project);
  }

  let team = null;
  if (teamId) {
    team = await Team.findOne({ _id: teamId, workspaceId }).lean();
    if (!team) throw new AppError('Team not found', 404, 'TEAM_NOT_FOUND');
    const ok = await canAccessTeam(workspaceId, membership, team);
    if (!ok) throw new AppError('You do not have access to this team', 403, 'FORBIDDEN');
  }

  const caps = await getWorkspaceProjectCapabilities(workspaceId, membership);
  const isTeamLead = team ? String(team.leadId || '') === String(membership.userId) : false;
  const effectiveRequesterRole =
    projectId && projectRole
      ? projectRole
      : isTeamLead
        ? 'TEAM_LEAD'
        : caps.highestRole;

  if (!['ADMIN', 'PROJECT_MANAGER', 'TEAM_LEAD'].includes(effectiveRequesterRole)) {
    throw new AppError(
      'Only Project Managers and Team Leads can submit resource requests',
      403,
      'FORBIDDEN'
    );
  }

  const targetRole = effectiveRequesterRole === 'PROJECT_MANAGER' ? 'ADMIN' : 'PROJECT_MANAGER';

  const reqDoc = await ResourceRequest.create({
    workspaceId,
    projectId,
    teamId,
    requesterId: actor._id,
    targetRole,
    type,
    title,
    description,
  });

  await recordActivity({
    workspaceId,
    projectId,
    actor,
    action: 'RESOURCE_REQUESTED',
    summary: `submitted ${type.toLowerCase().replace('_', ' ')} request: ${title}`,
    metadata: { requestId: reqDoc._id, targetRole },
  });

  let recipients = [];
  if (targetRole === 'ADMIN') {
    const admins = await WorkspaceMember.find({
      workspaceId,
      role: 'ADMIN',
      status: { $nin: ['REMOVED', 'DEACTIVATED'] },
      isActive: { $ne: false },
    })
      .select('userId')
      .lean();
    recipients = admins.map((a) => a.userId);
  } else if (project?.managerId) {
    recipients = [project.managerId];
  } else {
    const projects = await Project.find({ workspaceId, managerId: { $ne: null } })
      .select('managerId')
      .lean();
    recipients = [...new Set(projects.map((p) => String(p.managerId)))];
  }

  await notifyMany({
    workspaceId,
    recipientIds: recipients,
    actorId: actor._id,
    type: 'RESOURCE_REQUEST',
    title: `Resource request: ${title}`,
    message: `${actor.name} submitted a ${type.replace('_', ' ').toLowerCase()} request.`,
    entityType: 'RESOURCE_REQUEST',
    entityId: reqDoc._id,
    link: 'teams',
  });

  return ResourceRequest.findById(reqDoc._id)
    .populate('requesterId', USER_PUBLIC_FIELDS)
    .populate('projectId', '_id key name')
    .populate('teamId', '_id name')
    .lean();
}

export async function resolveResourceRequest(
  workspaceId,
  membership,
  actor,
  requestId,
  { status, resolutionNote = '' }
) {
  const reqDoc = await ResourceRequest.findOne({ _id: requestId, workspaceId });
  if (!reqDoc) {
    throw new AppError('Resource request not found', 404, 'REQUEST_NOT_FOUND');
  }

  if (membership.role !== 'ADMIN') {
    if (reqDoc.targetRole !== 'PROJECT_MANAGER') {
      throw new AppError('Only Workspace Admins can resolve PM resource requests', 403, 'FORBIDDEN');
    }
    if (reqDoc.projectId) {
      await assertProjectRole(workspaceId, membership, reqDoc.projectId, [
        'ADMIN',
        'PROJECT_MANAGER',
      ]);
    } else {
      const caps = await getWorkspaceProjectCapabilities(workspaceId, membership);
      if (caps.managedProjectIds.length === 0) {
        throw new AppError('You do not have permission to resolve this request', 403, 'FORBIDDEN');
      }
    }
  }

  reqDoc.status = status;
  reqDoc.reviewedBy = actor._id;
  reqDoc.resolutionNote = resolutionNote;
  await reqDoc.save();

  await notifyMany({
    workspaceId,
    recipientIds: [reqDoc.requesterId],
    actorId: actor._id,
    type: 'RESOURCE_REQUEST',
    title: `Resource request ${status.toLowerCase()}`,
    message: `${actor.name} marked "${reqDoc.title}" as ${status}.`,
    entityType: 'RESOURCE_REQUEST',
    entityId: reqDoc._id,
    link: 'teams',
  });

  return ResourceRequest.findById(reqDoc._id)
    .populate('requesterId', USER_PUBLIC_FIELDS)
    .populate('reviewedBy', USER_PUBLIC_FIELDS)
    .populate('projectId', '_id key name')
    .populate('teamId', '_id name')
    .lean();
}
