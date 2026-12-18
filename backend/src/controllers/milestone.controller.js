import * as milestoneService from '../services/milestone.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listWorkspaceMilestones = asyncHandler(async (req, res) => {
  const result = await milestoneService.listWorkspaceMilestones(
    req.membership.workspaceId,
    req.membership,
    req.query
  );
  res.status(200).json(result);
});

export const listProjectMilestones = asyncHandler(async (req, res) => {
  const result = await milestoneService.listProjectMilestones(
    req.membership.workspaceId,
    req.membership,
    req.params.projectId,
    req.query
  );
  res.status(200).json(result);
});

export const createMilestone = asyncHandler(async (req, res) => {
  const milestone = await milestoneService.createMilestone(
    req.membership.workspaceId,
    req.membership,
    req.user,
    req.params.projectId,
    req.body
  );
  res.status(201).json({ milestone });
});

export const updateMilestone = asyncHandler(async (req, res) => {
  const milestone = await milestoneService.updateMilestone(
    req.membership.workspaceId,
    req.membership,
    req.user,
    req.params.milestoneId,
    req.body
  );
  res.status(200).json({ milestone });
});

export const deleteMilestone = asyncHandler(async (req, res) => {
  const result = await milestoneService.deleteMilestone(
    req.membership.workspaceId,
    req.membership,
    req.params.milestoneId
  );
  res.status(200).json(result);
});
