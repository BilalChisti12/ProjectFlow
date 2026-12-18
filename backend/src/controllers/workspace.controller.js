import * as workspaceService from '../services/workspace.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listWorkspaces = asyncHandler(async (req, res) => {
  const workspaces = await workspaceService.listUserWorkspaces(req.user._id);
  res.status(200).json({ workspaces });
});

export const createWorkspace = asyncHandler(async (req, res) => {
  const result = await workspaceService.createWorkspace(req.user._id, req.body);
  res.status(201).json(result);
});

export const getBySlug = asyncHandler(async (req, res) => {
  const result = await workspaceService.getWorkspaceBySlug(
    req.user._id,
    req.params.slug
  );
  res.status(200).json(result);
});

export const updateWorkspace = asyncHandler(async (req, res) => {
  const workspace = await workspaceService.updateWorkspace(
    req.membership.workspaceId,
    req.body,
    req.user
  );
  res.status(200).json({ workspace });
});

export const deleteWorkspace = asyncHandler(async (req, res) => {
  const result = await workspaceService.deleteWorkspace(
    req.membership.workspaceId,
    req.body.confirmSlug
  );
  res.status(200).json(result);
});

export const listMembers = asyncHandler(async (req, res) => {
  const result = await workspaceService.listWorkspaceMembers(
    req.membership.workspaceId,
    req.query,
    req.membership
  );
  res.status(200).json(result);
});

export const addMember = asyncHandler(async (req, res) => {
  const member = await workspaceService.addWorkspaceMember(
    req.membership.workspaceId,
    req.membership,
    req.body,
    req.user
  );
  res.status(201).json({ member });
});

export const createEmployee = asyncHandler(async (req, res) => {
  const result = await workspaceService.createEmployeeAccount(
    req.membership.workspaceId,
    req.user,
    req.body
  );
  res.status(201).json(result);
});

export const getEmployeeProfile = asyncHandler(async (req, res) => {
  const profile = await workspaceService.getEmployeeProfile(
    req.membership.workspaceId,
    req.params.memberId
  );
  res.status(200).json(profile);
});

export const updateMemberRole = asyncHandler(async (req, res) => {
  const member = await workspaceService.updateWorkspaceMemberRole(
    req.membership.workspaceId,
    req.params.memberId,
    req.body,
    req.user
  );
  res.status(200).json({ member });
});

export const updateEmployee = asyncHandler(async (req, res) => {
  const member = await workspaceService.updateWorkspaceMemberDetails(
    req.membership.workspaceId,
    req.user,
    req.params.memberId,
    req.body
  );
  res.status(200).json({ member });
});

export const resetEmployeePassword = asyncHandler(async (req, res) => {
  const result = await workspaceService.resetEmployeeTemporaryPassword(
    req.membership.workspaceId,
    req.params.memberId,
    req.user
  );
  res.status(200).json(result);
});

export const removeMember = asyncHandler(async (req, res) => {
  const result = await workspaceService.removeWorkspaceMember(
    req.membership.workspaceId,
    req.membership,
    req.params.memberId,
    req.user
  );
  res.status(200).json({ removed: result.removed });
});
