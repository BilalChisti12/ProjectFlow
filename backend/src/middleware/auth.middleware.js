import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { cacheGet, cacheSet } from '../services/cache.service.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const AUTH_COOKIE_NAME = env.AUTH_COOKIE_NAME;

const USER_SELECT_FIELDS =
  '_id name email jobTitle department avatarColor isActive mustChangePassword notificationPreferences tokenVersion createdAt updatedAt';

export const requireAuth = asyncHandler(async (req, _res, next) => {
  const token = req.cookies?.[AUTH_COOKIE_NAME];
  if (!token) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw new AppError('Invalid or expired session', 401, 'UNAUTHORIZED');
  }

  if (!payload?.sub || typeof payload.tv !== 'number') {
    throw new AppError('Invalid session payload', 401, 'UNAUTHORIZED');
  }

  const cacheKey = `user:${payload.sub}`;
  let user = !env.isTest ? await cacheGet(cacheKey) : null;

  if (!user) {
    user = await User.findById(payload.sub).select(USER_SELECT_FIELDS).lean();
    if (user && !env.isTest) {
      await cacheSet(cacheKey, user, env.USER_CACHE_TTL_SECONDS);
    }
  }

  if (!user || user.tokenVersion !== payload.tv) {
    throw new AppError('Session has expired. Please sign in again.', 401, 'UNAUTHORIZED');
  }

  if (user.isActive === false) {
    throw new AppError(
      'Your account has been deactivated by an administrator',
      403,
      'ACCOUNT_DEACTIVATED'
    );
  }

  req.user = user;
  next();
});

export function requirePasswordUpdated(req, _res, next) {
  if (req.user?.mustChangePassword) {
    return next(
      new AppError(
        'You must change your temporary password before continuing',
        403,
        'PASSWORD_CHANGE_REQUIRED'
      )
    );
  }
  return next();
}
