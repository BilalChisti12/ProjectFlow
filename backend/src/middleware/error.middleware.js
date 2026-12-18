import { ZodError } from 'zod';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, 'NOT_FOUND'));
}

export function errorHandler(err, req, res, _next) {
  if (res.headersSent) {
    return;
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details ?? null,
      },
    });
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));

    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: details[0]?.message || 'Validation failed',
        details,
      },
    });
  }

  if (
    err?.type === 'entity.parse.failed' ||
    (err instanceof SyntaxError && err.status === 400 && 'body' in err)
  ) {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body',
        details: null,
      },
    });
  }

  if (err?.code === 11000) {
    const fields = err.keyPattern ? Object.keys(err.keyPattern) : [];
    const fieldLabel = fields.length > 0 ? fields.join(', ') : 'resource';
    return res.status(409).json({
      error: {
        code: 'CONFLICT',
        message: `A record with this ${fieldLabel} already exists`,
        details: fields.length > 0 ? { fields } : null,
      },
    });
  }

  if (err?.name === 'CastError') {
    return res.status(400).json({
      error: {
        code: 'INVALID_ID',
        message: 'Invalid identifier format',
        details: null,
      },
    });
  }

  if (err?.name === 'ValidationError') {
    const details = Object.values(err.errors || {}).map((item) => ({
      path: item.path,
      message: item.message,
    }));

    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: details[0]?.message || 'Database validation failed',
        details,
      },
    });
  }

  logger.error('Unhandled error', {
    requestId: req?.id,
    method: req?.method,
    path: req?.originalUrl,
    userId: req?.user?._id ? String(req.user._id) : undefined,
    name: err?.name,
    message: err?.message,
    stack: err?.stack,
  });

  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
      details: null,
    },
  });
}
