import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { withOptionalTransaction } from '../config/db.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AVATAR_COLORS } from '../constants/enums.js';
import { User } from '../models/User.js';
import { Workspace } from '../models/Workspace.js';
import { WorkspaceMember } from '../models/WorkspaceMember.js';
import { AppError } from '../utils/AppError.js';
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  needsRehash,
  verifyPassword,
} from '../utils/password.js';
import { cacheDel } from './cache.service.js';
import { sendPasswordResetEmail } from './mail.service.js';
import { listUserWorkspaces } from './workspace.service.js';

function slugifyWorkspaceName(name) {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'workspace'}-${suffix}`;
}

function timingSafeCompare(expected, provided) {
  const a = Buffer.from(String(expected || ''), 'utf8');
  const b = Buffer.from(String(provided || ''), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function sanitizeUser(user) {
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    jobTitle: user.jobTitle || '',
    department: user.department || '',
    avatarColor: user.avatarColor || AVATAR_COLORS[0],
    isActive: user.isActive !== false,
    mustChangePassword: Boolean(user.mustChangePassword),
    notificationPreferences: user.notificationPreferences || {
      taskAssigned: true,
      taskReviewed: true,
      deadlineReminder: true,
      comments: true,
      announcements: true,
    },
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function signAuthToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      tv: user.tokenVersion,
    },
    env.JWT_SECRET,
    {
      expiresIn: env.JWT_EXPIRES_IN,
      algorithm: 'HS256',
    }
  );
}

export async function loginUser({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash').lean();
  const hashToCheck = user ? user.passwordHash : DUMMY_PASSWORD_HASH;
  const isPasswordValid = await verifyPassword(password, hashToCheck);

  if (!user || !isPasswordValid) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  if (user.isActive === false) {
    throw new AppError(
      'Your account has been deactivated. Contact a workspace administrator.',
      403,
      'ACCOUNT_DEACTIVATED'
    );
  }

  if (needsRehash(user.passwordHash)) {
    try {
      const upgradedHash = await hashPassword(password);
      await User.updateOne({ _id: user._id }, { $set: { passwordHash: upgradedHash } });
    } catch (err) {
      logger.warn('Failed to upgrade legacy password hash on login', {
        userId: String(user._id),
        message: err?.message,
      });
    }
  }

  const token = signAuthToken(user);
  return { user: sanitizeUser(user), token };
}

export async function getAuthProfile(userId) {
  const user = await User.findById(userId).lean();
  if (!user) {
    throw new AppError('Account not found', 401, 'UNAUTHORIZED');
  }

  const workspaces = await listUserWorkspaces(userId);
  return {
    user: sanitizeUser(user),
    workspaces,
  };
}

export async function updateProfile(userId, updates) {
  const allowedUpdates = {};
  if (updates.name !== undefined) allowedUpdates.name = updates.name;
  if (updates.jobTitle !== undefined) allowedUpdates.jobTitle = updates.jobTitle;
  if (updates.department !== undefined) allowedUpdates.department = updates.department;
  if (updates.avatarColor !== undefined) allowedUpdates.avatarColor = updates.avatarColor;
  if (updates.notificationPreferences !== undefined) {
    allowedUpdates.notificationPreferences = updates.notificationPreferences;
  }

  const user = await User.findByIdAndUpdate(
    userId,
    { $set: allowedUpdates },
    { new: true, runValidators: true }
  ).lean();

  if (!user) {
    throw new AppError('Account not found', 404, 'USER_NOT_FOUND');
  }

  await cacheDel(`user:${userId}`);
  return sanitizeUser(user);
}

export async function changePassword(userId, { currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw new AppError('Account not found', 404, 'USER_NOT_FOUND');
  }

  const isCurrentValid = await verifyPassword(currentPassword, user.passwordHash);
  if (!isCurrentValid) {
    throw new AppError('Current password is incorrect', 401, 'INVALID_PASSWORD');
  }

  user.passwordHash = await hashPassword(newPassword);
  user.mustChangePassword = false;
  user.tokenVersion += 1;
  await user.save();

  await cacheDel(`user:${userId}`);
  return { token: signAuthToken(user) };
}

export async function getSetupStatus() {
  const hasUsers = Boolean(await User.exists({}));
  return {
    initialized: hasUsers,
    setupEnabled: !hasUsers && Boolean(env.ENABLE_INITIAL_SETUP || env.SETUP_TOKEN),
    requiresSetupToken: Boolean(env.SETUP_TOKEN),
  };
}

export async function bootstrapInitialAdmin({
  setupToken,
  name,
  email,
  password,
  workspaceName,
}) {
  if (!env.ENABLE_INITIAL_SETUP && !env.SETUP_TOKEN) {
    throw new AppError(
      'Initial web setup is disabled. Run the bootstrap-admin CLI script instead.',
      403,
      'SETUP_DISABLED'
    );
  }

  if (env.SETUP_TOKEN && !timingSafeCompare(env.SETUP_TOKEN, setupToken)) {
    throw new AppError('Invalid setup token', 403, 'INVALID_SETUP_TOKEN');
  }

  const existingUser = await User.exists({});
  if (existingUser) {
    throw new AppError('ProjectFlow is already initialized', 409, 'ALREADY_INITIALIZED');
  }

  const passwordHash = await hashPassword(password);
  const resolvedWorkspaceName = workspaceName || env.DEFAULT_WORKSPACE_NAME;
  const slug = slugifyWorkspaceName(resolvedWorkspaceName);
  const defaultDept = env.defaultDepartments[0] || 'Engineering';

  const { user, workspace } = await withOptionalTransaction(async (session) => {
    const existingInsideTx = await User.exists({}).session(session);
    if (existingInsideTx) {
      throw new AppError('ProjectFlow is already initialized', 409, 'ALREADY_INITIALIZED');
    }

    const [createdUser] = await User.create(
      [
        {
          name,
          email,
          passwordHash,
          jobTitle: 'Workspace Administrator',
          department: defaultDept,
          avatarColor: AVATAR_COLORS[0],
          isActive: true,
          mustChangePassword: false,
          tokenVersion: 1,
        },
      ],
      { session }
    );

    const [createdWorkspace] = await Workspace.create(
      [
        {
          name: resolvedWorkspaceName,
          slug,
          description: 'Primary organization workspace',
          createdBy: createdUser._id,
          orgSyncedAt: new Date(),
        },
      ],
      { session }
    );

    await WorkspaceMember.create(
      [
        {
          workspaceId: createdWorkspace._id,
          userId: createdUser._id,
          role: 'ADMIN',
          department: defaultDept,
          status: 'ACTIVE',
          isActive: true,
        },
      ],
      { session }
    );

    return { user: createdUser, workspace: createdWorkspace };
  });

  return {
    user: sanitizeUser(user),
    workspace,
    token: signAuthToken(user),
  };
}

export async function requestPasswordReset(email) {
  const genericResponse = {
    ok: true,
    message: 'If an account matches that email, password reset instructions have been sent.',
  };

  const user = await User.findOne({ email }).select('_id name email isActive').lean();
  if (!user || user.isActive === false) {
    return genericResponse;
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_TTL_MS);

  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        resetPasswordTokenHash: tokenHash,
        resetPasswordExpiresAt: expiresAt,
      },
    }
  );

  const resetUrl = `${env.APP_URL.replace(/\/$/, '')}/reset-password?token=${rawToken}`;
  try {
    await sendPasswordResetEmail({
      email: user.email,
      name: user.name,
      resetUrl,
    });
  } catch (err) {
    logger.error('Failed to send password reset email', {
      userId: String(user._id),
      message: err?.message,
    });
  }

  return genericResponse;
}

export async function resetPasswordWithToken({ token, newPassword }) {
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

  const user = await User.findOne({
    resetPasswordTokenHash: tokenHash,
    resetPasswordExpiresAt: { $gt: new Date() },
  }).select('+passwordHash +resetPasswordTokenHash +resetPasswordExpiresAt');

  if (!user) {
    throw new AppError('Reset link is invalid or has expired', 400, 'INVALID_RESET_TOKEN');
  }

  if (user.isActive === false) {
    throw new AppError(
      'Your account has been deactivated. Contact a workspace administrator.',
      403,
      'ACCOUNT_DEACTIVATED'
    );
  }

  user.passwordHash = await hashPassword(newPassword);
  user.mustChangePassword = false;
  user.resetPasswordTokenHash = null;
  user.resetPasswordExpiresAt = null;
  user.tokenVersion += 1;
  await user.save();

  await cacheDel(`user:${user._id}`);

  return {
    ok: true,
    message: 'Password reset successfully. Please sign in with your new password.',
  };
}
