import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { withOptionalTransaction } from '../config/db.js';
import { AVATAR_COLORS } from '../constants/enums.js';
import { WORKSPACE_ROLE_RANK } from '../constants/permissions.js';
import { Activity } from '../models/Activity.js';
import { Announcement } from '../models/Announcement.js';
import { Attachment } from '../models/Attachment.js';
import { Comment } from '../models/Comment.js';
import { Milestone } from '../models/Milestone.js';
import { Notification } from '../models/Notification.js';
import { Project } from '../models/Project.js';
import { ResourceRequest } from '../models/ResourceRequest.js';
import { Task } from '../models/Task.js';
import { Team } from '../models/Team.js';
import { User } from '../models/User.js';
import { Workspace } from '../models/Workspace.js';
import { WorkspaceMember } from '../models/WorkspaceMember.js';
import { AppError } from '../utils/AppError.js';
import { escapeRegex } from '../utils/escapeRegex.js';
import { hashPassword } from '../utils/password.js';
import { getWorkspaceProjectCapabilities, resolveProjectRole } from './access.service.js';
import { recordActivity } from './activity.service.js';
import { cacheDel, cacheDelPrefix } from './cache.service.js';
import { deleteManyAttachmentObjects } from './storage.service.js';

function toObjectId(id) {
  return id instanceof mongoose.Types.ObjectId
    ? id
    : new mongoose.Types.ObjectId(String(id));
}

function formatWorkspace(workspace, role = null) {
  const dto = {
    _id: workspace._id,
    name: workspace.name,
    slug: workspace.slug,
    description: workspace.description || '',
    settings: workspace.settings || {
      requireTeamLeadReview: true,
      departments: ['Engineering', 'Product', 'QA', 'Design'],
    },
    createdBy: workspace.createdBy,
    createdAt: workspace.createdAt,
    updatedAt: workspace.updatedAt,
  };

  if (role) {
    dto.role = role;
  }

  return dto;
}

function formatMember(memberDoc) {
  const userObj = memberDoc.userId;
  const userActive = userObj?._id ? userObj.isActive !== false : true;
  const memberActive =
    memberDoc.isActive !== false &&
    memberDoc.status !== 'DEACTIVATED' &&
    memberDoc.status !== 'REMOVED';

  return {
    _id: memberDoc._id,
    workspaceId: memberDoc.workspaceId,
    userId: userObj?._id || memberDoc.userId,
    role: memberDoc.role,
    department: memberDoc.department || userObj?.department || '',
    isActive: memberActive && userActive,
    membershipActive: memberActive,
    joinedAt: memberDoc.joinedAt,
    user: userObj?._id
      ? {
          _id: userObj._id,
          name: userObj.name,
          email: userObj.email,
          jobTitle: userObj.jobTitle || '',
          department: userObj.department || '',
          avatarColor: userObj.avatarColor || '#4F46E5',
          isActive: userActive,
        }
      : undefined,
  };
}

const TEMP_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const TEMP_LOWER = 'abcdefghjkmnpqrstuvwxyz';
const TEMP_DIGITS = '23456789';
const TEMP_SPECIAL = '@#$%';
const TEMP_ALL = TEMP_UPPER + TEMP_LOWER + TEMP_DIGITS + TEMP_SPECIAL;

function pickRandomChar(charset) {
  return charset[crypto.randomInt(0, charset.length)];
}

export function generateTemporaryPassword(length = 12) {
  const chars = [
    pickRandomChar(TEMP_UPPER),
    pickRandomChar(TEMP_LOWER),
    pickRandomChar(TEMP_DIGITS),
    pickRandomChar(TEMP_SPECIAL),
  ];

  while (chars.length < length) {
    chars.push(pickRandomChar(TEMP_ALL));
  }

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join('');
}

function slugifyName(name) {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

  return base.length >= 2 ? base : 'workspace';
}

async function resolveUniqueSlug(requestedSlug, name) {
  if (requestedSlug) {
    const existing = await Workspace.exists({ slug: requestedSlug });
    if (existing) {
      throw new AppError('This workspace slug is already taken', 409, 'SLUG_EXISTS');
    }
    return requestedSlug;
  }

  const base = slugifyName(name);
  let candidate = base;
  while (await Workspace.exists({ slug: candidate })) {
    const suffix = crypto.randomBytes(2).toString('hex');
    candidate = `${base.slice(0, 55)}-${suffix}`;
  }
  return candidate;
}

export async function listUserWorkspaces(userId) {
  const memberships = await WorkspaceMember.find({
    userId,
    status: { $nin: ['REMOVED', 'DEACTIVATED'] },
    isActive: { $ne: false },
  })
    .sort({ joinedAt: 1 })
    .populate('workspaceId')
    .lean();

  return memberships
    .filter((m) => Boolean(m.workspaceId))
    .map((m) => formatWorkspace(m.workspaceId, m.role));
}

async function getAdminWorkspaceIds(userId, excludeWorkspaceId = null) {
  const adminMemberships = await WorkspaceMember.find({
    userId,
    role: 'ADMIN',
    status: { $nin: ['REMOVED', 'DEACTIVATED'] },
    isActive: { $ne: false },
  })
    .select('workspaceId')
    .lean();

  const excludeStr = excludeWorkspaceId ? String(excludeWorkspaceId) : null;
  const ids = [];
  for (const m of adminMemberships) {
    if (excludeStr && String(m.workspaceId) === excludeStr) continue;
    ids.push(m.workspaceId);
  }
  return ids;
}

/**
 * Ensure active employees from all workspaces administered by `adminUserId`
 * are available as active EMPLOYEE members in `workspaceId` (unless explicitly removed).
 */
async function syncAdminWorkforceToWorkspace(workspaceId, adminUserId) {
  const sourceWorkspaceIds = await getAdminWorkspaceIds(adminUserId, workspaceId);
  if (sourceWorkspaceIds.length === 0) return;

  const [targetWorkspace, existingMembers] = await Promise.all([
    Workspace.findById(workspaceId).select('+removedMemberIds').lean(),
    WorkspaceMember.find({ workspaceId }).select('userId').lean(),
  ]);
  if (!targetWorkspace) return;

  const excludedIds = new Set([
    String(adminUserId),
    ...(targetWorkspace.removedMemberIds || []).map((id) => String(id)),
    ...existingMembers.map((m) => String(m.userId)),
  ]);

  const sourceMembers = await WorkspaceMember.find({
    workspaceId: { $in: sourceWorkspaceIds },
    status: { $nin: ['REMOVED', 'DEACTIVATED'] },
    isActive: { $ne: false },
  })
    .populate('userId', '_id department isActive')
    .lean();

  const toEnroll = new Map();
  for (const m of sourceMembers) {
    const u = m.userId;
    if (!u || u.isActive === false) continue;
    const uid = String(u._id);
    if (excludedIds.has(uid) || toEnroll.has(uid)) continue;
    toEnroll.set(uid, {
      userId: u._id,
      department: m.department || u.department || '',
    });
  }

  if (toEnroll.size === 0) return;

  const now = new Date();
  await WorkspaceMember.bulkWrite(
    [...toEnroll.values()].map((entry) => ({
      updateOne: {
        filter: { workspaceId, userId: entry.userId },
        update: {
          $setOnInsert: {
            workspaceId,
            userId: entry.userId,
            role: 'EMPLOYEE',
            department: entry.department,
            status: 'ACTIVE',
            isActive: true,
            joinedAt: now,
          },
        },
        upsert: true,
      },
    })),
    { ordered: false }
  );
}

/**
 * Run a one-time atomic backfill for legacy workspaces where orgSyncedAt is unset.
 */
async function ensureWorkspaceOrgSynced(workspaceId, adminUserId) {
  const claimed = await Workspace.findOneAndUpdate(
    { _id: workspaceId, orgSyncedAt: null },
    { $set: { orgSyncedAt: new Date() } },
    { new: true }
  )
    .select('_id')
    .lean();

  if (claimed) {
    await syncAdminWorkforceToWorkspace(workspaceId, adminUserId);
  }
}

/**
 * Propagate a newly created or added employee into all other workspaces
 * administered by `actorUserId` (unless previously removed from a target workspace).
 */
async function syncEmployeeToAdminWorkspaces({
  actorUserId,
  targetUserId,
  department = '',
  excludeWorkspaceId = null,
}) {
  if (!actorUserId || !targetUserId) return;
  const adminWorkspaceIds = await getAdminWorkspaceIds(actorUserId, excludeWorkspaceId);
  if (adminWorkspaceIds.length === 0) return;

  const [eligibleWorkspaces, existingMemberships] = await Promise.all([
    Workspace.find({
      _id: { $in: adminWorkspaceIds },
      removedMemberIds: { $ne: targetUserId },
    })
      .select('_id')
      .lean(),
    WorkspaceMember.find({
      workspaceId: { $in: adminWorkspaceIds },
      userId: targetUserId,
    })
      .select('workspaceId')
      .lean(),
  ]);

  const existingSet = new Set(existingMemberships.map((m) => String(m.workspaceId)));
  const targetWorkspaceIds = eligibleWorkspaces
    .map((ws) => ws._id)
    .filter((wsId) => !existingSet.has(String(wsId)));

  if (targetWorkspaceIds.length === 0) return;

  const now = new Date();
  await WorkspaceMember.bulkWrite(
    targetWorkspaceIds.map((wsId) => ({
      updateOne: {
        filter: { workspaceId: wsId, userId: targetUserId },
        update: {
          $setOnInsert: {
            workspaceId: wsId,
            userId: targetUserId,
            role: 'EMPLOYEE',
            department,
            status: 'ACTIVE',
            isActive: true,
            joinedAt: now,
          },
        },
        upsert: true,
      },
    })),
    { ordered: false }
  );
}

export async function createWorkspace(userId, { name, slug, description = '' }) {
  const isWorkspaceAdmin = await WorkspaceMember.exists({
    userId,
    role: 'ADMIN',
    status: { $nin: ['REMOVED', 'DEACTIVATED'] },
    isActive: { $ne: false },
  });

  if (!isWorkspaceAdmin) {
    throw new AppError(
      'Only workspace administrators can create workspaces',
      403,
      'FORBIDDEN'
    );
  }

  const resolvedSlug = await resolveUniqueSlug(slug, name);

  const { workspace, membership } = await withOptionalTransaction(async (session) => {
    const sessionOpt = session ? { session } : undefined;
    const [createdWorkspace] = await Workspace.create(
      [
        {
          name,
          slug: resolvedSlug,
          description,
          createdBy: userId,
          orgSyncedAt: new Date(),
        },
      ],
      sessionOpt
    );

    try {
      const [createdMembership] = await WorkspaceMember.create(
        [
          {
            workspaceId: createdWorkspace._id,
            userId,
            role: 'ADMIN',
            status: 'ACTIVE',
            isActive: true,
          },
        ],
        sessionOpt
      );
      return { workspace: createdWorkspace, membership: createdMembership };
    } catch (err) {
      if (!session) {
        await WorkspaceMember.deleteMany({ workspaceId: createdWorkspace._id });
        await Workspace.deleteOne({ _id: createdWorkspace._id });
      }
      throw err;
    }
  });

  await syncAdminWorkforceToWorkspace(workspace._id, userId);

  return {
    workspace: formatWorkspace(workspace, 'ADMIN'),
    membership: {
      _id: membership._id,
      workspaceId: membership.workspaceId,
      userId: membership.userId,
      role: membership.role,
      joinedAt: membership.joinedAt,
    },
  };
}

export async function getWorkspaceBySlug(userId, slug) {
  const workspace = await Workspace.findOne({ slug }).lean();
  if (!workspace) {
    throw new AppError('Workspace not found', 404, 'WORKSPACE_NOT_FOUND');
  }

  const membership = await WorkspaceMember.findOne({
    workspaceId: workspace._id,
    userId,
  }).lean();

  if (!membership || membership.status === 'REMOVED') {
    throw new AppError('Workspace not found', 404, 'WORKSPACE_NOT_FOUND');
  }

  if (membership.isActive === false || membership.status === 'DEACTIVATED') {
    throw new AppError(
      'Your workspace access has been deactivated',
      403,
      'MEMBERSHIP_DEACTIVATED'
    );
  }

  if (membership.role === 'ADMIN') {
    await ensureWorkspaceOrgSynced(workspace._id, userId);
  }

  const caps = await getWorkspaceProjectCapabilities(workspace._id, {
    userId: membership.userId,
    role: membership.role,
  });

  return {
    workspace: formatWorkspace(workspace, membership.role),
    currentUserRole: membership.role,
    effectiveRole: caps.highestRole,
    projectRoles: {
      managedCount: caps.managedProjectIds.length,
      ledCount: caps.ledProjectIds.length + caps.ledTeamIds.length,
      memberCount: caps.memberProjectIds.length,
    },
  };
}

export async function updateWorkspace(workspaceId, updates, actorUser = null) {
  if (updates.slug) {
    const conflict = await Workspace.exists({
      slug: updates.slug,
      _id: { $ne: workspaceId },
    });
    if (conflict) {
      throw new AppError('This workspace slug is already taken', 409, 'SLUG_EXISTS');
    }
  }

  const allowedUpdates = {};
  if (updates.name !== undefined) allowedUpdates.name = updates.name;
  if (updates.slug !== undefined) allowedUpdates.slug = updates.slug;
  if (updates.description !== undefined) allowedUpdates.description = updates.description;

  if (updates.settings) {
    if (updates.settings.requireTeamLeadReview !== undefined) {
      allowedUpdates['settings.requireTeamLeadReview'] =
        updates.settings.requireTeamLeadReview;
    }
    if (updates.settings.departments !== undefined) {
      allowedUpdates['settings.departments'] = updates.settings.departments;
    }
  }

  const updated = await Workspace.findByIdAndUpdate(
    workspaceId,
    { $set: allowedUpdates },
    { new: true, runValidators: true }
  ).lean();

  if (!updated) {
    throw new AppError('Workspace not found', 404, 'WORKSPACE_NOT_FOUND');
  }

  if (actorUser) {
    await recordActivity({
      workspaceId,
      actor: actorUser,
      action: 'WORKSPACE_UPDATED',
      summary: `updated workspace settings for ${updated.name}`,
      metadata: { updatedFields: Object.keys(allowedUpdates) },
    });
  }

  await cacheDel(`ws:${workspaceId}`);
  return formatWorkspace(updated, 'ADMIN');
}

export async function deleteWorkspace(workspaceId, confirmSlug) {
  const workspace = await Workspace.findById(workspaceId).lean();
  if (!workspace) {
    throw new AppError('Workspace not found', 404, 'WORKSPACE_NOT_FOUND');
  }

  if (workspace.slug !== confirmSlug) {
    throw new AppError(
      'Confirmation slug does not match workspace slug',
      400,
      'SLUG_MISMATCH'
    );
  }

  let cursorId = null;
  // Stream attachment metadata in bounded chunks so workspace deletion scales safely
  while (true) {
    const query = { workspaceId };
    if (cursorId) query._id = { $gt: cursorId };
    const chunk = await Attachment.find(query)
      .sort({ _id: 1 })
      .limit(250)
      .select('_id workspaceId storageDriver storageKey storedName')
      .lean();
    if (chunk.length === 0) break;
    await deleteManyAttachmentObjects(chunk);
    cursorId = chunk[chunk.length - 1]._id;
  }

  await Promise.all([
    Attachment.deleteMany({ workspaceId }),
    Comment.deleteMany({ workspaceId }),
    Activity.deleteMany({ workspaceId }),
    Notification.deleteMany({ workspaceId }),
    Announcement.deleteMany({ workspaceId }),
    ResourceRequest.deleteMany({ workspaceId }),
    Milestone.deleteMany({ workspaceId }),
    Task.deleteMany({ workspaceId }),
    Project.deleteMany({ workspaceId }),
    Team.deleteMany({ workspaceId }),
    WorkspaceMember.deleteMany({ workspaceId }),
    Workspace.deleteOne({ _id: workspaceId }),
  ]);

  await Promise.all([
    cacheDel(`ws:${workspaceId}`),
    cacheDelPrefix(`ws_member:${workspaceId}:`),
  ]);

  return { deleted: true };
}

export async function listWorkspaceMembers(workspaceId, filters = {}, actorMembership = null) {
  if (actorMembership?.role === 'ADMIN') {
    await ensureWorkspaceOrgSynced(workspaceId, actorMembership.userId);
  }

  const format = filters.format === 'options' ? 'options' : 'full';
  const page = Math.max(1, Number(filters.page) || 1);
  const defaultLimit = format === 'options' ? 200 : 50;
  const limit = Math.min(200, Math.max(1, Number(filters.limit) || defaultLimit));
  const skip = (page - 1) * limit;

  const wsOid = toObjectId(workspaceId);
  const baseMatch = {
    workspaceId: wsOid,
    status: { $ne: 'REMOVED' },
  };
  if (filters.role) baseMatch.role = filters.role;

  let matchingProjectUserIds = [];
  let searchRegex = null;
  if (filters.q && filters.q.trim()) {
    searchRegex = new RegExp(escapeRegex(filters.q.trim()), 'i');
    const matchingProjects = await Project.find({
      workspaceId,
      status: { $ne: 'ARCHIVED' },
      $or: [{ name: searchRegex }, { key: searchRegex }],
    })
      .select('managerId teamLeadIds memberIds teamIds')
      .lean();

    const teamIds = matchingProjects.flatMap((p) => p.teamIds || []);
    const projectTeams =
      teamIds.length > 0
        ? await Team.find({ _id: { $in: teamIds }, workspaceId, status: { $ne: 'ARCHIVED' } })
            .select('leadId memberIds')
            .lean()
        : [];

    const uidSet = new Set();
    for (const project of matchingProjects) {
      if (project.managerId) uidSet.add(String(project.managerId));
      for (const id of project.teamLeadIds || []) uidSet.add(String(id));
      for (const id of project.memberIds || []) uidSet.add(String(id));
    }
    for (const team of projectTeams) {
      if (team.leadId) uidSet.add(String(team.leadId));
      for (const id of team.memberIds || []) uidSet.add(String(id));
    }
    matchingProjectUserIds = [...uidSet].map((id) => toObjectId(id));
  }

  const pipeline = [
    { $match: baseMatch },
    {
      $lookup: {
        from: User.collection.name,
        localField: 'userId',
        foreignField: '_id',
        as: 'userDoc',
      },
    },
    { $unwind: '$userDoc' },
    {
      $addFields: {
        effectiveDepartment: {
          $cond: [
            {
              $and: [{ $ne: ['$department', null] }, { $ne: ['$department', ''] }],
            },
            '$department',
            { $ifNull: ['$userDoc.department', ''] },
          ],
        },
        effectiveActive: {
          $and: [
            { $ne: ['$isActive', false] },
            { $ne: ['$status', 'DEACTIVATED'] },
            { $ne: ['$userDoc.isActive', false] },
          ],
        },
        roleRank: {
          $switch: {
            branches: Object.entries(WORKSPACE_ROLE_RANK).map(([roleKey, rank]) => ({
              case: { $eq: ['$role', roleKey] },
              then: rank,
            })),
            default: 99,
          },
        },
      },
    },
  ];

  const postLookupMatch = {};
  if (filters.department) {
    postLookupMatch.effectiveDepartment = filters.department;
  }
  if (filters.active === 'true') {
    postLookupMatch.effectiveActive = true;
  } else if (filters.active === 'false') {
    postLookupMatch.effectiveActive = false;
  }
  if (searchRegex) {
    postLookupMatch.$or = [
      { 'userDoc.name': searchRegex },
      { 'userDoc.email': searchRegex },
      { effectiveDepartment: searchRegex },
      { 'userDoc.jobTitle': searchRegex },
      ...(matchingProjectUserIds.length > 0
        ? [{ userId: { $in: matchingProjectUserIds } }]
        : []),
    ];
  }
  if (Object.keys(postLookupMatch).length > 0) {
    pipeline.push({ $match: postLookupMatch });
  }

  pipeline.push(
    { $sort: { roleRank: 1, joinedAt: 1, _id: 1 } },
    {
      $facet: {
        total: [{ $count: 'count' }],
        items: [{ $skip: skip }, { $limit: limit }],
      },
    }
  );

  const [aggResult] = await WorkspaceMember.aggregate(pipeline);
  const rawItems = aggResult?.items || [];
  const total = aggResult?.total?.[0]?.count || 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  const formattedMembers = rawItems.map((m) =>
    formatMember({
      ...m,
      userId: {
        _id: m.userDoc._id,
        name: m.userDoc.name,
        email: m.userDoc.email,
        jobTitle: m.userDoc.jobTitle,
        department: m.userDoc.department,
        avatarColor: m.userDoc.avatarColor,
        isActive: m.userDoc.isActive,
      },
    })
  );

  if (format === 'options' || formattedMembers.length === 0) {
    return {
      members: formattedMembers,
      meta: { total, page, limit, totalPages },
    };
  }

  const pageUserIds = formattedMembers.map((m) => m.userId);
  const teams = await Team.find({
    workspaceId,
    status: { $ne: 'ARCHIVED' },
    $or: [{ leadId: { $in: pageUserIds } }, { memberIds: { $in: pageUserIds } }],
  })
    .select('_id leadId memberIds')
    .lean();

  const relevantTeamIds = teams.map((t) => t._id);
  const projects = await Project.find({
    workspaceId,
    status: { $ne: 'ARCHIVED' },
    $or: [
      { managerId: { $in: pageUserIds } },
      { teamLeadIds: { $in: pageUserIds } },
      { memberIds: { $in: pageUserIds } },
      ...(relevantTeamIds.length > 0 ? [{ teamIds: { $in: relevantTeamIds } }] : []),
    ],
  })
    .select('_id key name clientName managerId teamLeadIds memberIds teamIds status')
    .lean();

  const enriched = formattedMembers.map((formatted) => {
    const uid = String(formatted.userId);
    const ledTeamIds = teams
      .filter((t) => String(t.leadId || '') === uid)
      .map((t) => t._id);
    const memberTeamIds = teams
      .filter((t) => (t.memberIds || []).some((id) => String(id) === uid))
      .map((t) => t._id);

    const projectAssignments = [];
    for (const project of projects) {
      const pRole = resolveProjectRole({
        membership: { userId: uid, role: 'EMPLOYEE' },
        project,
        teamSets: { ledTeamIds, memberTeamIds },
      });
      if (pRole) {
        projectAssignments.push({
          projectId: project._id,
          key: project.key,
          name: project.name,
          clientName: project.clientName || '',
          projectRole: pRole,
        });
      }
    }

    return {
      ...formatted,
      projectAssignments,
    };
  });

  return {
    members: enriched,
    meta: { total, page, limit, totalPages },
  };
}

export async function addWorkspaceMember(
  workspaceId,
  actorMembership,
  { email, role, department = '' },
  actorUser = null
) {
  if (actorMembership.role !== 'ADMIN') {
    throw new AppError(
      'Only workspace administrators can add members to a workspace',
      403,
      'FORBIDDEN'
    );
  }

  const targetUser = await User.findOne({ email })
    .select('_id name email jobTitle department avatarColor isActive')
    .lean();

  if (!targetUser) {
    throw new AppError(
      'No employee account found with that email. Use Add Employee to provision a new account.',
      404,
      'USER_NOT_FOUND'
    );
  }

  const existing = await WorkspaceMember.findOne({
    workspaceId,
    userId: targetUser._id,
  });

  if (existing && existing.status !== 'REMOVED') {
    throw new AppError('User is already a member of this workspace', 409, 'ALREADY_MEMBER');
  }

  await Workspace.updateOne(
    { _id: workspaceId },
    { $pull: { removedMemberIds: targetUser._id } }
  );

  let created;
  if (existing) {
    existing.role = role;
    existing.department = department || targetUser.department || '';
    existing.status = 'ACTIVE';
    existing.isActive = true;
    existing.removedAt = null;
    existing.joinedAt = new Date();
    created = await existing.save();
  } else {
    created = await WorkspaceMember.create({
      workspaceId,
      userId: targetUser._id,
      role,
      department: department || targetUser.department || '',
      status: 'ACTIVE',
      isActive: true,
    });
  }

  await cacheDel(`ws_member:${workspaceId}:${targetUser._id}`);

  await syncEmployeeToAdminWorkspaces({
    actorUserId: actorMembership.userId,
    targetUserId: targetUser._id,
    department: created.department,
    excludeWorkspaceId: workspaceId,
  });

  if (actorUser) {
    await recordActivity({
      workspaceId,
      actor: actorUser,
      action: 'MEMBER_ADDED',
      summary: `added ${targetUser.name} as ${role}`,
      metadata: { targetUserId: targetUser._id, role },
    });
  }

  return formatMember({
    _id: created._id,
    workspaceId: created.workspaceId,
    userId: targetUser,
    role: created.role,
    department: created.department,
    status: created.status,
    isActive: created.isActive,
    joinedAt: created.joinedAt,
  });
}

export function pickAvatarColor(email) {
  let sum = 0;
  for (let i = 0; i < email.length; i += 1) {
    sum += email.charCodeAt(i);
  }
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
}

export async function createEmployeeAccount(
  workspaceId,
  actorUser,
  { name, email, password, jobTitle = '', department = '', role = 'EMPLOYEE' }
) {
  const existing = await User.exists({ email });
  if (existing) {
    throw new AppError('An account with this email already exists', 409, 'EMAIL_EXISTS');
  }

  const workspace = await Workspace.findById(workspaceId).select('name').lean();
  if (!workspace) {
    throw new AppError('Workspace not found', 404, 'WORKSPACE_NOT_FOUND');
  }

  const temporaryPassword = password || generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  const { user, member } = await withOptionalTransaction(async (session) => {
    const sessionOpt = session ? { session } : undefined;
    const [createdUser] = await User.create(
      [
        {
          name,
          email,
          passwordHash,
          jobTitle,
          department,
          avatarColor: pickAvatarColor(email),
          isActive: true,
          mustChangePassword: true,
        },
      ],
      sessionOpt
    );

    try {
      const [createdMember] = await WorkspaceMember.create(
        [
          {
            workspaceId,
            userId: createdUser._id,
            role,
            department,
            status: 'ACTIVE',
            isActive: true,
          },
        ],
        sessionOpt
      );
      return { user: createdUser, member: createdMember };
    } catch (err) {
      if (!session) {
        await WorkspaceMember.deleteMany({ userId: createdUser._id });
        await User.deleteOne({ _id: createdUser._id });
      }
      throw err;
    }
  });

  await syncEmployeeToAdminWorkspaces({
    actorUserId: actorUser?._id,
    targetUserId: user._id,
    department: member.department || user.department || '',
    excludeWorkspaceId: workspaceId,
  });

  await recordActivity({
    workspaceId,
    actor: actorUser,
    action: 'EMPLOYEE_CREATED',
    summary: `created employee account for ${user.name} (${role})`,
    metadata: { targetUserId: user._id, role, department },
  });

  return {
    member: formatMember({
      _id: member._id,
      workspaceId,
      userId: user.toObject(),
      role: member.role,
      department: member.department,
      status: member.status,
      isActive: member.isActive,
      joinedAt: member.joinedAt,
    }),
    temporaryPassword,
  };
}

export async function updateWorkspaceMemberRole(
  workspaceId,
  memberId,
  { role },
  actorUser = null
) {
  const member = await WorkspaceMember.findOne({
    _id: memberId,
    workspaceId,
    status: { $ne: 'REMOVED' },
  });
  if (!member) {
    throw new AppError('Workspace member not found', 404, 'MEMBER_NOT_FOUND');
  }

  if (member.role === 'ADMIN' && role !== 'ADMIN') {
    const adminCount = await WorkspaceMember.countDocuments({
      workspaceId,
      role: 'ADMIN',
      status: { $nin: ['REMOVED', 'DEACTIVATED'] },
      isActive: { $ne: false },
    });
    if (adminCount <= 1) {
      throw new AppError(
        'Workspace must retain at least one ADMIN',
        400,
        'LAST_ADMIN_REQUIRED'
      );
    }
  }

  const previousRole = member.role;
  member.role = role;
  await member.save();
  await cacheDel(`ws_member:${workspaceId}:${member.userId}`);
  await member.populate('userId', '_id name email jobTitle department avatarColor isActive');

  if (actorUser && previousRole !== role) {
    await recordActivity({
      workspaceId,
      actor: actorUser,
      action: 'MEMBER_UPDATED',
      summary: `changed ${member.userId?.name || 'member'} role from ${previousRole} to ${role}`,
      metadata: { memberId: member._id, previousRole, role },
    });
  }

  return formatMember(member);
}

export async function updateWorkspaceMemberDetails(
  workspaceId,
  actorUser,
  memberId,
  updates
) {
  const member = await WorkspaceMember.findOne({
    _id: memberId,
    workspaceId,
    status: { $ne: 'REMOVED' },
  });
  if (!member) {
    throw new AppError('Workspace member not found', 404, 'MEMBER_NOT_FOUND');
  }

  const isRemovingAdminPrivilege =
    member.role === 'ADMIN' &&
    ((updates.role !== undefined && updates.role !== 'ADMIN') ||
      updates.isActive === false);

  if (isRemovingAdminPrivilege) {
    const activeAdmins = await WorkspaceMember.countDocuments({
      workspaceId,
      role: 'ADMIN',
      status: { $nin: ['REMOVED', 'DEACTIVATED'] },
      isActive: { $ne: false },
    });
    if (activeAdmins <= 1) {
      throw new AppError(
        'Workspace must retain at least one active ADMIN',
        400,
        'LAST_ADMIN_REQUIRED'
      );
    }
  }

  const adminWorkspaceIds =
    updates.department !== undefined && actorUser?._id
      ? await getAdminWorkspaceIds(actorUser._id, workspaceId)
      : [];

  const userUpdates = {};
  if (updates.name !== undefined) userUpdates.name = updates.name;
  if (updates.jobTitle !== undefined) userUpdates.jobTitle = updates.jobTitle;
  if (updates.department !== undefined) {
    member.department = updates.department;
    const hasExternalMembership = await WorkspaceMember.exists({
      userId: member.userId,
      workspaceId: { $nin: [workspaceId, ...adminWorkspaceIds] },
      status: { $ne: 'REMOVED' },
    });
    if (!hasExternalMembership) {
      userUpdates.department = updates.department;
    }
  }
  if (updates.role !== undefined) member.role = updates.role;
  if (updates.isActive !== undefined) {
    member.isActive = updates.isActive;
    member.status = updates.isActive ? 'ACTIVE' : 'DEACTIVATED';
  }

  if (Object.keys(userUpdates).length > 0) {
    await User.updateOne({ _id: member.userId }, { $set: userUpdates });
  }
  await member.save();
  if (updates.department !== undefined && adminWorkspaceIds.length > 0) {
    await WorkspaceMember.updateMany(
      {
        workspaceId: { $in: adminWorkspaceIds },
        userId: member.userId,
        status: { $ne: 'REMOVED' },
      },
      { $set: { department: updates.department } }
    );
    await Promise.all(
      adminWorkspaceIds.map((wsId) => cacheDel(`ws_member:${wsId}:${member.userId}`))
    );
  }
  await Promise.all([
    cacheDel(`ws_member:${workspaceId}:${member.userId}`),
    cacheDel(`user:${member.userId}`),
  ]);
  await member.populate('userId', '_id name email jobTitle department avatarColor isActive');

  if (updates.isActive === false) {
    await recordActivity({
      workspaceId,
      actor: actorUser,
      action: 'EMPLOYEE_DEACTIVATED',
      summary: `deactivated workspace access for ${member.userId?.name || 'employee'}`,
      metadata: { targetUserId: member.userId?._id },
    });
  } else if (updates.isActive === true) {
    await recordActivity({
      workspaceId,
      actor: actorUser,
      action: 'EMPLOYEE_ACTIVATED',
      summary: `activated workspace access for ${member.userId?.name || 'employee'}`,
      metadata: { targetUserId: member.userId?._id },
    });
  } else {
    await recordActivity({
      workspaceId,
      actor: actorUser,
      action: 'EMPLOYEE_UPDATED',
      summary: `updated profile details for ${member.userId?.name || 'employee'}`,
      metadata: { targetUserId: member.userId?._id },
    });
  }

  return formatMember(member);
}

export async function resetEmployeeTemporaryPassword(workspaceId, memberId, actorUser) {
  const member = await WorkspaceMember.findOne({
    _id: memberId,
    workspaceId,
    status: { $ne: 'REMOVED' },
  }).populate('userId', '_id name email jobTitle department avatarColor isActive');
  if (!member || !member.userId) {
    throw new AppError('Employee not found in this workspace', 404, 'MEMBER_NOT_FOUND');
  }
  if (
    member.isActive === false ||
    member.status === 'DEACTIVATED' ||
    member.userId.isActive === false
  ) {
    throw new AppError(
      'Activate the employee account before resetting its temporary password',
      400,
      'EMPLOYEE_INACTIVE'
    );
  }

  const workspace = await Workspace.findById(workspaceId).select('name').lean();
  if (!workspace) {
    throw new AppError('Workspace not found', 404, 'WORKSPACE_NOT_FOUND');
  }

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  await User.updateOne(
    { _id: member.userId._id },
    {
      $set: { passwordHash, mustChangePassword: true },
      $inc: { tokenVersion: 1 },
    }
  );
  await cacheDel(`user:${member.userId._id}`);

  await recordActivity({
    workspaceId,
    actor: actorUser,
    action: 'EMPLOYEE_UPDATED',
    summary: `issued a new temporary password for ${member.userId.name}`,
    metadata: { targetUserId: member.userId._id, resetPassword: true },
  });

  return {
    member: formatMember(member.toObject()),
    temporaryPassword,
  };
}

export async function getEmployeeProfile(workspaceId, memberId) {
  const member = await WorkspaceMember.findOne({
    _id: memberId,
    workspaceId,
    status: { $ne: 'REMOVED' },
  })
    .populate('userId', '_id name email jobTitle department avatarColor isActive createdAt')
    .lean();

  if (!member || !member.userId) {
    throw new AppError('Employee not found', 404, 'MEMBER_NOT_FOUND');
  }

  const targetUserId = member.userId._id;
  const uid = String(targetUserId);
  const nowDate = new Date();

  const [teams, allWorkspaceProjects, tasks, statsAgg] = await Promise.all([
    Team.find({
      workspaceId,
      $or: [{ leadId: targetUserId }, { memberIds: targetUserId }],
    })
      .select('_id name department leadId memberIds status')
      .lean(),
    Project.find({ workspaceId })
      .select('_id key name clientName status priority deadline managerId teamLeadIds memberIds teamIds')
      .lean(),
    Task.find({ workspaceId, assigneeId: targetUserId })
      .sort({ updatedAt: -1 })
      .limit(25)
      .populate('projectId', '_id key name')
      .lean(),
    Task.aggregate([
      {
        $match: {
          workspaceId: toObjectId(workspaceId),
          assigneeId: toObjectId(targetUserId),
        },
      },
      {
        $group: {
          _id: null,
          totalTasks: { $sum: 1 },
          completedTasks: {
            $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] },
          },
          inProgressTasks: {
            $sum: { $cond: [{ $eq: ['$status', 'IN_PROGRESS'] }, 1, 0] },
          },
          overdueTasks: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $ne: ['$status', 'COMPLETED'] },
                    { $ne: ['$dueDate', null] },
                    { $lt: ['$dueDate', nowDate] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
  ]);

  const ledTeamIds = teams
    .filter((t) => String(t.leadId || '') === uid)
    .map((t) => t._id);
  const memberTeamIds = teams
    .filter((t) => (t.memberIds || []).some((id) => String(id) === uid))
    .map((t) => t._id);

  const projects = [];
  for (const project of allWorkspaceProjects) {
    const projectRole = resolveProjectRole({
      membership: { userId: uid, role: 'EMPLOYEE' },
      project,
      teamSets: { ledTeamIds, memberTeamIds },
    });
    if (projectRole) {
      projects.push({
        _id: project._id,
        key: project.key,
        name: project.name,
        clientName: project.clientName || '',
        status: project.status,
        priority: project.priority,
        deadline: project.deadline,
        projectRole,
      });
    }
  }

  const rawStats = statsAgg[0] || {};
  const stats = {
    totalTasks: rawStats.totalTasks || 0,
    completedTasks: rawStats.completedTasks || 0,
    inProgressTasks: rawStats.inProgressTasks || 0,
    overdueTasks: rawStats.overdueTasks || 0,
  };

  return {
    member: formatMember(member),
    teams,
    projects,
    tasks,
    stats,
  };
}

export async function removeWorkspaceMember(
  workspaceId,
  actorMembership,
  memberId,
  actorUser = null
) {
  const member = await WorkspaceMember.findOne({
    _id: memberId,
    workspaceId,
    status: { $ne: 'REMOVED' },
  }).lean();
  if (!member) {
    throw new AppError('Workspace member not found', 404, 'MEMBER_NOT_FOUND');
  }

  const isSelf = member.userId.toString() === actorMembership.userId.toString();

  if (actorMembership.role !== 'ADMIN' && !isSelf) {
    throw new AppError(
      'Only workspace administrators can remove other members',
      403,
      'FORBIDDEN'
    );
  }

  if (member.role === 'ADMIN') {
    const adminCount = await WorkspaceMember.countDocuments({
      workspaceId,
      role: 'ADMIN',
      status: { $nin: ['REMOVED', 'DEACTIVATED'] },
      isActive: { $ne: false },
    });
    if (adminCount <= 1) {
      throw new AppError(
        'Cannot remove the last ADMIN from the workspace',
        400,
        'LAST_ADMIN_REQUIRED'
      );
    }
  }

  await Promise.all([
    Task.updateMany(
      { workspaceId, assigneeId: member.userId },
      { $set: { assigneeId: null } }
    ),
    Team.updateMany(
      { workspaceId, leadId: member.userId },
      { $set: { leadId: null } }
    ),
    Team.updateMany(
      { workspaceId },
      { $pull: { memberIds: member.userId } }
    ),
    Project.updateMany(
      { workspaceId, managerId: member.userId },
      { $set: { managerId: null } }
    ),
    Project.updateMany(
      { workspaceId },
      { $pull: { teamLeadIds: member.userId, memberIds: member.userId } }
    ),
    WorkspaceMember.updateOne(
      { _id: member._id, workspaceId },
      {
        $set: {
          status: 'REMOVED',
          isActive: false,
          removedAt: new Date(),
        },
      }
    ),
  ]);

  await cacheDel(`ws_member:${workspaceId}:${member.userId}`);

  if (actorUser) {
    const targetUser = await User.findById(member.userId).select('name').lean();
    await recordActivity({
      workspaceId,
      actor: actorUser,
      action: 'MEMBER_REMOVED',
      summary: `removed ${targetUser?.name || 'a member'} from workspace`,
      metadata: { targetUserId: member.userId },
    });
  }

  return { removed: true, removedUserId: member.userId };
}
