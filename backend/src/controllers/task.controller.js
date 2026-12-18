import * as taskService from '../services/task.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listWorkspaceTasks = asyncHandler(async (req, res) => {
  const result = await taskService.listWorkspaceTasks(
    req.membership.workspaceId,
    req.membership,
    req.query
  );
  res.status(200).json(result);
});

export const listProjectTasks = asyncHandler(async (req, res) => {
  const result = await taskService.listProjectTasks(
    req.membership.workspaceId,
    req.membership,
    req.params.projectId,
    req.query
  );
  res.status(200).json(result);
});

export const createTask = asyncHandler(async (req, res) => {
  const task = await taskService.createTask(
    req.membership.workspaceId,
    req.membership,
    req.params.projectId,
    req.user,
    req.body
  );
  res.status(201).json({ task });
});

export const getTask = asyncHandler(async (req, res) => {
  const result = await taskService.getTaskDetails(
    req.membership.workspaceId,
    req.membership,
    req.params.taskId
  );
  res.status(200).json(result);
});

export const updateTask = asyncHandler(async (req, res) => {
  const task = await taskService.updateTask(
    req.membership.workspaceId,
    req.membership,
    req.workspaceSettings,
    req.user,
    req.params.taskId,
    req.body
  );
  res.status(200).json({ task });
});

export const moveTask = asyncHandler(async (req, res) => {
  const task = await taskService.moveTask(
    req.membership.workspaceId,
    req.membership,
    req.workspaceSettings,
    req.user,
    req.params.taskId,
    req.body
  );
  res.status(200).json({ task });
});

export const reviewTask = asyncHandler(async (req, res) => {
  const task = await taskService.reviewTask(
    req.membership.workspaceId,
    req.membership,
    req.user,
    req.params.taskId,
    req.body
  );
  res.status(200).json({ task });
});

export const requestDeadlineExtension = asyncHandler(async (req, res) => {
  const task = await taskService.requestDeadlineExtension(
    req.membership.workspaceId,
    req.membership,
    req.user,
    req.params.taskId,
    req.body
  );
  res.status(200).json({ task });
});

export const decideDeadlineExtension = asyncHandler(async (req, res) => {
  const task = await taskService.decideDeadlineExtension(
    req.membership.workspaceId,
    req.membership,
    req.user,
    req.params.taskId,
    req.body
  );
  res.status(200).json({ task });
});

export const escalateTask = asyncHandler(async (req, res) => {
  const task = await taskService.escalateBlockedTask(
    req.membership.workspaceId,
    req.membership,
    req.user,
    req.params.taskId,
    req.body
  );
  res.status(200).json({ task });
});

export const deleteTask = asyncHandler(async (req, res) => {
  const result = await taskService.deleteTask(
    req.membership.workspaceId,
    req.membership,
    req.params.taskId
  );
  res.status(200).json(result);
});
