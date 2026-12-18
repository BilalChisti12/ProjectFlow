import * as teamService from '../services/team.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listTeams = asyncHandler(async (req, res) => {
  const result = await teamService.listTeams(
    req.membership.workspaceId,
    req.membership,
    req.query
  );
  res.status(200).json(result);
});

export const createTeam = asyncHandler(async (req, res) => {
  const team = await teamService.createTeam(
    req.membership.workspaceId,
    req.user,
    req.body
  );
  res.status(201).json({ team });
});

export const getTeam = asyncHandler(async (req, res) => {
  const result = await teamService.getTeamDetails(
    req.membership.workspaceId,
    req.membership,
    req.params.teamId
  );
  res.status(200).json(result);
});

export const updateTeam = asyncHandler(async (req, res) => {
  const team = await teamService.updateTeam(
    req.membership.workspaceId,
    req.membership,
    req.user,
    req.params.teamId,
    req.body
  );
  res.status(200).json({ team });
});

export const addTeamMember = asyncHandler(async (req, res) => {
  const team = await teamService.addTeamMember(
    req.membership.workspaceId,
    req.membership,
    req.user,
    req.params.teamId,
    req.body.userId
  );
  res.status(200).json({ team });
});

export const removeTeamMember = asyncHandler(async (req, res) => {
  const team = await teamService.removeTeamMember(
    req.membership.workspaceId,
    req.membership,
    req.user,
    req.params.teamId,
    req.params.userId
  );
  res.status(200).json({ team });
});

export const deleteTeam = asyncHandler(async (req, res) => {
  const result = await teamService.deleteTeam(
    req.membership.workspaceId,
    req.user,
    req.params.teamId
  );
  res.status(200).json(result);
});
