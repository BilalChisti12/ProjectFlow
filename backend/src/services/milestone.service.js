import { Milestone } from '../models/Milestone.js';
import { AppError } from '../utils/AppError.js';
import {
  assertProjectAccess,
  assertProjectRole,
  buildAccessibleProjectFilter,
} from './access.service.js';
import { recordActivity } from './activity.service.js';

export async function listProjectMilestones(
  workspaceId,
  membership,
  projectId,
  { page = 1, limit = 50 } = {}
) {
  await assertProjectAccess(workspaceId, membership, projectId);
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
  const skip = (safePage - 1) * safeLimit;
  const filter = { workspaceId, projectId };

  const [milestones, total] = await Promise.all([
    Milestone.find(filter)
      .sort({ dueDate: 1, _id: 1 })
      .skip(skip)
      .limit(safeLimit)
      .lean(),
    Milestone.countDocuments(filter),
  ]);

  return {
    milestones,
    meta: {
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

export async function listWorkspaceMilestones(
  workspaceId,
  membership,
  { page = 1, limit = 50 } = {}
) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
  const skip = (safePage - 1) * safeLimit;

  const projectFilter = await buildAccessibleProjectFilter(workspaceId, membership);
  const { Project } = await import('../models/Project.js');
  const projects = await Project.find(projectFilter).select('_id').lean();
  const projectIds = projects.map((p) => p._id);

  if (projectIds.length === 0) {
    return {
      milestones: [],
      meta: { total: 0, page: safePage, limit: safeLimit, totalPages: 1 },
    };
  }

  const filter = { workspaceId, projectId: { $in: projectIds } };
  const [milestones, total] = await Promise.all([
    Milestone.find(filter)
      .sort({ dueDate: 1, _id: 1 })
      .skip(skip)
      .limit(safeLimit)
      .populate('projectId', '_id key name status')
      .lean(),
    Milestone.countDocuments(filter),
  ]);

  return {
    milestones,
    meta: {
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

export async function createMilestone(workspaceId, membership, actor, projectId, payload) {
  const { project } = await assertProjectRole(workspaceId, membership, projectId, [
    'ADMIN',
    'PROJECT_MANAGER',
  ]);

  const milestone = await Milestone.create({
    workspaceId,
    projectId: project._id,
    title: payload.title,
    description: payload.description || '',
    dueDate: payload.dueDate,
    status: payload.status || 'PLANNED',
    completedAt: payload.status === 'COMPLETED' ? new Date() : null,
    createdBy: actor._id,
  });

  await recordActivity({
    workspaceId,
    projectId: project._id,
    actor,
    action: 'MILESTONE_CREATED',
    summary: `created milestone "${milestone.title}" on ${project.key}`,
    metadata: { milestoneId: milestone._id },
  });

  return milestone.toObject();
}

export async function updateMilestone(workspaceId, membership, actor, milestoneId, updates) {
  const milestone = await Milestone.findOne({ _id: milestoneId, workspaceId });
  if (!milestone) {
    throw new AppError('Milestone not found', 404, 'MILESTONE_NOT_FOUND');
  }

  const { project } = await assertProjectRole(workspaceId, membership, milestone.projectId, [
    'ADMIN',
    'PROJECT_MANAGER',
  ]);

  if (updates.title !== undefined) milestone.title = updates.title;
  if (updates.description !== undefined) milestone.description = updates.description;
  if (updates.dueDate !== undefined) milestone.dueDate = updates.dueDate;
  if (updates.status !== undefined) {
    milestone.status = updates.status;
    milestone.completedAt = updates.status === 'COMPLETED' ? new Date() : null;
  }

  await milestone.save();

  await recordActivity({
    workspaceId,
    projectId: project._id,
    actor,
    action:
      updates.status === 'COMPLETED' ? 'MILESTONE_COMPLETED' : 'MILESTONE_UPDATED',
    summary:
      updates.status === 'COMPLETED'
        ? `completed milestone "${milestone.title}" on ${project.key}`
        : `updated milestone "${milestone.title}" on ${project.key}`,
    metadata: { milestoneId: milestone._id, status: milestone.status },
  });

  return milestone.toObject();
}

export async function deleteMilestone(workspaceId, membership, milestoneId) {
  const milestone = await Milestone.findOne({ _id: milestoneId, workspaceId }).lean();
  if (!milestone) {
    throw new AppError('Milestone not found', 404, 'MILESTONE_NOT_FOUND');
  }

  await assertProjectRole(workspaceId, membership, milestone.projectId, [
    'ADMIN',
    'PROJECT_MANAGER',
  ]);
  await Milestone.deleteOne({ _id: milestoneId, workspaceId });

  return { deleted: true };
}
