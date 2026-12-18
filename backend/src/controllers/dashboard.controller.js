import * as dashboardService from '../services/dashboard.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getDashboard = asyncHandler(async (req, res) => {
  const dashboard = await dashboardService.getWorkspaceDashboard(
    req.membership.workspaceId,
    req.membership,
    { tzOffsetMinutes: req.query.tzOffsetMinutes ?? 0 }
  );
  res.status(200).json(dashboard);
});
