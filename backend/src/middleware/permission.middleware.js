import { hasPermission } from '../constants/permissions.js';
import { AppError } from '../utils/AppError.js';

export function requirePermission(permission) {
  return (req, _res, next) => {
    if (
      !req.membership ||
      !hasPermission(req.membership.role, permission, req.workspaceSettings)
    ) {
      return next(
        new AppError('You do not have permission to perform this action', 403, 'FORBIDDEN')
      );
    }
    return next();
  };
}
