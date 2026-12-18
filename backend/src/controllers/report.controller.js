import * as reportService from '../services/report.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getReports = asyncHandler(async (req, res) => {
  const report = await reportService.getWorkspaceReports(
    req.membership.workspaceId,
    req.membership
  );
  res.status(200).json(report);
});

export const listActivity = asyncHandler(async (req, res) => {
  const result = await reportService.listWorkspaceActivity(
    req.membership.workspaceId,
    req.membership,
    req.query
  );
  res.status(200).json(result);
});
