import { env } from '../config/env.js';
import { AUTH_COOKIE_NAME } from '../middleware/auth.middleware.js';
import * as authService from '../services/auth.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function getCookieOptions() {
  const crossSite = Boolean(env.CROSS_ORIGIN_COOKIES && env.isProduction);
  return {
    httpOnly: true,
    sameSite: crossSite ? 'none' : 'lax',
    secure: env.isProduction,
    path: '/api',
    maxAge: env.AUTH_COOKIE_MAX_AGE_MS,
  };
}

function setAuthCookie(res, token) {
  res.cookie(AUTH_COOKIE_NAME, token, getCookieOptions());
}

function clearAuthCookie(res) {
  const { maxAge: _maxAge, ...clearOptions } = getCookieOptions();
  res.clearCookie(AUTH_COOKIE_NAME, clearOptions);
}

export const login = asyncHandler(async (req, res) => {
  const { user, token } = await authService.loginUser(req.body);
  setAuthCookie(res, token);
  res.status(200).json({ user });
});

export const logout = asyncHandler(async (_req, res) => {
  clearAuthCookie(res);
  res.status(200).json({ ok: true });
});

export const getMe = asyncHandler(async (req, res) => {
  const profile = await authService.getAuthProfile(req.user._id);
  res.status(200).json(profile);
});

export const updateMe = asyncHandler(async (req, res) => {
  const user = await authService.updateProfile(req.user._id, req.body);
  res.status(200).json({ user });
});

export const changePassword = asyncHandler(async (req, res) => {
  const { token } = await authService.changePassword(req.user._id, req.body);
  setAuthCookie(res, token);
  res.status(200).json({ ok: true });
});

export const getSetupStatus = asyncHandler(async (_req, res) => {
  const status = await authService.getSetupStatus();
  res.status(200).json(status);
});

export const bootstrapAdmin = asyncHandler(async (req, res) => {
  const { user, workspace, token } = await authService.bootstrapInitialAdmin(req.body);
  setAuthCookie(res, token);
  res.status(201).json({ user, workspace });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const result = await authService.requestPasswordReset(req.body.email);
  res.status(200).json(result);
});

export const resetPassword = asyncHandler(async (req, res) => {
  const result = await authService.resetPasswordWithToken(req.body);
  clearAuthCookie(res);
  res.status(200).json(result);
});
