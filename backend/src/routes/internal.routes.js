import crypto from 'crypto';
import { Router } from 'express';
import { env } from '../config/env.js';
import { syncAllDeadlineNotifications } from '../services/notification.service.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

function verifyCronSecret(req, _res, next) {
  if (!env.CRON_SECRET) {
    return next(new AppError('Cron endpoint is not configured', 503, 'CRON_DISABLED'));
  }

  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const headerSecret = String(req.headers['x-cron-secret'] || bearerToken).trim();

  if (!headerSecret) {
    return next(new AppError('Unauthorized cron request', 401, 'UNAUTHORIZED'));
  }

  const expectedBuf = Buffer.from(env.CRON_SECRET, 'utf8');
  const providedBuf = Buffer.from(headerSecret, 'utf8');
  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return next(new AppError('Unauthorized cron request', 401, 'UNAUTHORIZED'));
  }

  return next();
}

router.post(
  '/cron/deadlines',
  verifyCronSecret,
  asyncHandler(async (_req, res) => {
    const result = await syncAllDeadlineNotifications();
    res.status(200).json({ ok: true, ...result });
  })
);

export default router;
