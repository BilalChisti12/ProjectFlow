import * as projectService from '../services/project.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listProjects = asyncHandler(async (req, res) => {
  const result = await projectService.listProjects(
    req.membership.workspaceId,
    req.membership,
    req.query
  );
  res.status(200).json(result);
});

export const createProject = asyncHandler(async (req, res) => {
  const project = await projectService.createProject(
    req.membership.workspaceId,
    req.membership,
    req.user,
    req.body
  );
  res.status(201).json({ project });
});

export const getProject = asyncHandler(async (req, res) => {
  const result = await projectService.getProject(
    req.membership.workspaceId,
    req.membership,
    req.params.projectId
  );
  res.status(200).json(result);
});

export const updateProject = asyncHandler(async (req, res) => {
  const project = await projectService.updateProject(
    req.membership.workspaceId,
    req.membership,
    req.user,
    req.params.projectId,
    req.body
  );
  res.status(200).json({ project });
});

export const deleteProject = asyncHandler(async (req, res) => {
  const result = await projectService.deleteProject(
    req.membership.workspaceId,
    req.membership,
    req.params.projectId
  );
  res.status(200).json(result);
});
