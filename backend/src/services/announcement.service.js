import { Announcement } from '../models/Announcement.js';
import { Project } from '../models/Project.js';
import { Team } from '../models/Team.js';
import { WorkspaceMember } from '../models/WorkspaceMember.js';
import { AppError } from '../utils/AppError.js';
import {
  assertProjectAccess,
  assertProjectRole,
  buildAccessibleProjectFilter,
  getUserTeamSets,
} from './access.service.js';
import { recordActivity } from './activity.service.js';
import { notifyMany } from './notification.service.js';

const USER_PUBLIC_FIELDS = '_id name email avatarColor';

export async function listAnnouncements(
  workspaceId,
  membership,
  { projectId, scope, page = 1, limit = 50 } = {}
) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
  const skip = (safePage - 1) * safeLimit;

  let filter;

  if (projectId) {
    await assertProjectAccess(workspaceId, membership, projectId);
    filter = { workspaceId, projectId };
  } else if (membership.role === 'ADMIN') {
    filter = { workspaceId };
  } else {
    const [projectFilter, teamSets] = await Promise.all([
      buildAccessibleProjectFilter(workspaceId, membership),
      getUserTeamSets(workspaceId, membership.userId),
    ]);
    const projects = await Project.find(projectFilter).select('_id').lean();
    const projectIds = projects.map((p) => p._id);

    filter = {
      workspaceId,
      $or: [
        { scope: 'WORKSPACE' },
        ...(projectIds.length > 0 ? [{ projectId: { $in: projectIds } }] : []),
        ...(teamSets.allTeamIds.length > 0
          ? [{ teamId: { $in: teamSets.allTeamIds } }]
          : []),
      ],
    };
  }

  if (scope) {
    filter = { ...filter, scope };
  }

  const [announcements, total] = await Promise.all([
    Announcement.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(safeLimit)
      .populate('authorId', USER_PUBLIC_FIELDS)
      .populate('projectId', '_id key name')
      .populate('teamId', '_id name')
      .lean(),
    Announcement.countDocuments(filter),
  ]);

  return {
    announcements,
    meta: {
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

export async function createAnnouncement(
  workspaceId,
  membership,
  actor,
  { scope = 'WORKSPACE', projectId = null, teamId = null, title, body }
) {
  let recipients = [];
  let scopedProjectId = null;
  let scopedTeamId = null;

  if (scope === 'WORKSPACE') {
    if (membership.role !== 'ADMIN') {
      throw new AppError(
        'Only Workspace Admins can broadcast workspace-wide announcements',
        403,
        'FORBIDDEN'
      );
    }
    const members = await WorkspaceMember.find({
      workspaceId,
      status: { $nin: ['REMOVED', 'DEACTIVATED'] },
      isActive: { $ne: false },
    })
      .select('userId')
      .lean();
    recipients = members.map((m) => m.userId);
  } else if (scope === 'PROJECT') {
    if (!projectId) {
      throw new AppError('projectId is required for project announcements', 400, 'MISSING_PROJECT');
    }
    scopedProjectId = projectId;
    const { project } = await assertProjectRole(workspaceId, membership, projectId, [
      'ADMIN',
      'PROJECT_MANAGER',
    ]);
    const teams = project.teamIds?.length
      ? await Team.find({ workspaceId, _id: { $in: project.teamIds } })
          .select('leadId memberIds')
          .lean()
      : [];
    recipients = [
      project.managerId,
      ...(project.teamLeadIds || []),
      ...(project.memberIds || []),
      ...teams.flatMap((t) => [t.leadId, ...(t.memberIds || [])]),
    ];
  } else if (scope === 'TEAM') {
    if (!teamId) {
      throw new AppError('teamId is required for team announcements', 400, 'MISSING_TEAM');
    }
    scopedTeamId = teamId;
    const team = await Team.findOne({ _id: teamId, workspaceId }).lean();
    if (!team) throw new AppError('Team not found', 404, 'TEAM_NOT_FOUND');
    const isTeamLead = String(team.leadId || '') === String(membership.userId);
    const managesTeamProject =
      membership.role === 'ADMIN' ||
      isTeamLead ||
      Boolean(
        await Project.exists({
          workspaceId,
          teamIds: team._id,
          managerId: membership.userId,
        })
      );
    if (!managesTeamProject) {
      throw new AppError('You do not have permission to post to this team', 403, 'FORBIDDEN');
    }
    recipients = [team.leadId, ...(team.memberIds || [])];
  }

  const announcement = await Announcement.create({
    workspaceId,
    projectId: scopedProjectId,
    teamId: scopedTeamId,
    authorId: actor._id,
    scope,
    title,
    body,
  });

  await recordActivity({
    workspaceId,
    projectId: scopedProjectId,
    actor,
    action: 'ANNOUNCEMENT_CREATED',
    summary: `posted announcement "${title}"`,
    metadata: { announcementId: announcement._id, scope },
  });

  await notifyMany({
    workspaceId,
    recipientIds: recipients,
    actorId: actor._id,
    type: 'ANNOUNCEMENT',
    title: `Announcement: ${title}`,
    message: `${actor.name} posted: ${body.slice(0, 120)}`,
    entityType: 'ANNOUNCEMENT',
    entityId: announcement._id,
    link: scopedProjectId ? `projects/${scopedProjectId}` : 'announcements',
    prefKey: 'announcements',
  });

  return Announcement.findById(announcement._id)
    .populate('authorId', USER_PUBLIC_FIELDS)
    .populate('projectId', '_id key name')
    .populate('teamId', '_id name')
    .lean();
}

export async function deleteAnnouncement(workspaceId, membership, announcementId) {
  const doc = await Announcement.findOne({ _id: announcementId, workspaceId }).lean();
  if (!doc) {
    throw new AppError('Announcement not found', 404, 'ANNOUNCEMENT_NOT_FOUND');
  }

  const isAuthor = String(doc.authorId) === String(membership.userId);
  if (membership.role !== 'ADMIN' && !isAuthor) {
    throw new AppError('You cannot delete this announcement', 403, 'FORBIDDEN');
  }

  await Announcement.deleteOne({ _id: doc._id, workspaceId });
  return { deleted: true };
}
