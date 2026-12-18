import { env } from '../config/env.js';
import { Workspace } from '../models/Workspace.js';
import { WorkspaceMember } from '../models/WorkspaceMember.js';
import { cacheGet, cacheSet } from '../services/cache.service.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { OBJECT_ID_REGEX } from '../validators/common.validator.js';

export const requireWorkspaceMember = asyncHandler(async (req, _res, next) => {
  const { workspaceId } = req.params;

  if (!workspaceId || !OBJECT_ID_REGEX.test(workspaceId)) {
    throw new AppError('Invalid workspace identifier', 400, 'INVALID_ID');
  }

  const memberCacheKey = `ws_member:${workspaceId}:${req.user._id}`;
  const workspaceCacheKey = `ws:${workspaceId}`;

  let membership = !env.isTest ? await cacheGet(memberCacheKey) : null;
  let workspace = !env.isTest ? await cacheGet(workspaceCacheKey) : null;

  if (!membership || !workspace) {
    const [fetchedMembership, fetchedWorkspace] = await Promise.all([
      membership
        ? Promise.resolve(membership)
        : WorkspaceMember.findOne({ workspaceId, userId: req.user._id }).lean(),
      workspace
        ? Promise.resolve(workspace)
        : Workspace.findById(workspaceId).select('_id settings').lean(),
    ]);

    membership = fetchedMembership;
    workspace = fetchedWorkspace;

    if (!env.isTest) {
      if (membership) {
        await cacheSet(memberCacheKey, membership, env.USER_CACHE_TTL_SECONDS);
      }
      if (workspace) {
        await cacheSet(workspaceCacheKey, workspace, env.WORKSPACE_CACHE_TTL_SECONDS);
      }
    }
  }

  if (!membership || !workspace || membership.status === 'REMOVED') {
    throw new AppError('You do not have access to this workspace', 403, 'FORBIDDEN');
  }

  if (membership.isActive === false || membership.status === 'DEACTIVATED') {
    throw new AppError(
      'Your workspace access has been deactivated',
      403,
      'MEMBERSHIP_DEACTIVATED'
    );
  }

  req.membership = {
    _id: membership._id,
    workspaceId: membership.workspaceId,
    userId: membership.userId,
    role: membership.role,
    department: membership.department || '',
    isActive: membership.isActive !== false,
  };

  req.workspaceSettings = workspace.settings || {
    requireTeamLeadReview: true,
    departments: ['Engineering', 'Product', 'QA', 'Design'],
  };

  next();
});
