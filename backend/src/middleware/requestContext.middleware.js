import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

export function requestContext(req, res, next) {
  const incomingId = req.get('x-request-id');
  const requestId =
    incomingId && /^[a-zA-Z0-9._-]{8,64}$/.test(incomingId)
      ? incomingId
      : crypto.randomUUID();

  req.id = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = process.hrtime.bigint();
  const isAttachmentRoute = req.path.includes('/attachments');
  const timeoutMs = isAttachmentRoute
    ? Math.max(env.REQUEST_TIMEOUT_MS, env.ATTACHMENT_REQUEST_TIMEOUT_MS)
    : env.REQUEST_TIMEOUT_MS;

  const timer = setTimeout(() => {
    if (!res.headersSent) {
      logger.warn('Request timed out', {
        requestId,
        method: req.method,
        path: req.originalUrl,
        timeoutMs,
      });
      res.status(504).json({
        error: {
          code: 'REQUEST_TIMEOUT',
          message: 'The server took too long to respond. Please try again.',
          details: null,
        },
      });
    }
  }, timeoutMs);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  res.on('finish', () => {
    clearTimeout(timer);
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    if (!env.isTest && req.path !== '/api/health') {
      logger.info('HTTP request', {
        requestId,
        method: req.method,
        path: req.originalUrl.split('?')[0],
        statusCode: res.statusCode,
        durationMs: Math.round(durationMs * 10) / 10,
        userId: req.user?._id ? String(req.user._id) : undefined,
      });
    }
  });

  res.on('close', () => {
    clearTimeout(timer);
  });

  next();
}
