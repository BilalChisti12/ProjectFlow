import { env, isOriginAllowed } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function extractOrigin(urlValue) {
  try {
    return new URL(urlValue).origin;
  } catch {
    return null;
  }
}

/**
 * Layered CSRF defense for cookie-authenticated mutations:
 * 1. Relies on HttpOnly cookies and strict CORS allowlist/patterns.
 * 2. Validates Origin or Referer against allowed origins when present.
 * 3. When Origin/Referer are absent in production, requires X-Requested-With: ProjectFlow
 *    (except /api/internal/cron/* which authenticates via CRON_SECRET).
 * 4. Enforces application/json on standard requests with bodies, and multipart origin checks on uploads.
 */
export function csrfProtection(req, _res, next) {
  if (!MUTATING_METHODS.has(req.method)) {
    return next();
  }

  if (req.path.startsWith('/internal/')) {
    return next();
  }

  const origin = req.get('origin');
  const referer = req.get('referer');
  const hasCustomHeader = req.get('x-requested-with') === env.CSRF_HEADER_VALUE;

  if (origin) {
    if (!isOriginAllowed(origin)) {
      return next(new AppError('Cross-origin mutation blocked', 403, 'CSRF_FORBIDDEN'));
    }
  } else if (referer) {
    const refererOrigin = extractOrigin(referer);
    if (!refererOrigin || !isOriginAllowed(refererOrigin)) {
      return next(new AppError('Cross-origin referer blocked', 403, 'CSRF_FORBIDDEN'));
    }
  } else if (!env.isTest && !hasCustomHeader) {
    return next(
      new AppError('Missing origin or X-Requested-With header', 403, 'CSRF_FORBIDDEN')
    );
  }

  const contentLength = Number(req.get('content-length') || 0);
  const hasBody = contentLength > 0 || Boolean(req.get('transfer-encoding'));

  if (hasBody) {
    const isAttachmentUpload =
      req.path.endsWith('/attachments') && req.is('multipart/form-data');

    if (isAttachmentUpload) {
      if (!env.isTest && !origin && !referer && !hasCustomHeader) {
        return next(new AppError('Missing upload origin verification', 403, 'CSRF_FORBIDDEN'));
      }
      return next();
    }

    if (!req.is('application/json')) {
      return next(
        new AppError('Content-Type must be application/json', 415, 'UNSUPPORTED_MEDIA_TYPE')
      );
    }
  }

  return next();
}
