import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { env } from '../config/env.js';
import { getRedisClient } from '../services/cache.service.js';

function createRateLimitResponse(message) {
  return {
    error: {
      code: 'RATE_LIMITED',
      message,
      details: null,
    },
  };
}

function buildOptionalRedisStore(prefix) {
  const client = getRedisClient();
  if (!client) return undefined;
  return new RedisStore({
    prefix,
    sendCommand: (...args) => client.call(...args),
  });
}

export function resolveClientIpKey(req) {
  return ipKeyGenerator(req.ip || req.socket?.remoteAddress || '127.0.0.1');
}

export function createAuthRateLimiter({
  max = env.AUTH_RATE_LIMIT_MAX,
  skip = () => env.isTest,
} = {}) {
  return rateLimit({
    windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    passOnStoreError: true,
    skip,
    store: buildOptionalRedisStore(`${env.REDIS_PREFIX}rl:auth:`),
    keyGenerator: (req) => {
      const ipKey = resolveClientIpKey(req);
      const email =
        typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      return email ? `auth:${ipKey}:${email}` : `auth:${ipKey}`;
    },
    message: createRateLimitResponse(
      'Too many authentication attempts. Please try again later.'
    ),
  });
}

export function createApiRateLimiter({
  max = env.RATE_LIMIT_MAX,
  skip = () => env.isTest,
} = {}) {
  return rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    passOnStoreError: true,
    skip,
    store: buildOptionalRedisStore(`${env.REDIS_PREFIX}rl:api:`),
    keyGenerator: (req) => {
      if (req.user?._id) {
        return `user:${req.user._id}`;
      }
      return resolveClientIpKey(req);
    },
    message: createRateLimitResponse('Too many requests. Please slow down.'),
  });
}

export const authRateLimiter = createAuthRateLimiter();
export const apiRateLimiter = createApiRateLimiter();
export const userApiRateLimiter = createApiRateLimiter({ max: env.RATE_LIMIT_MAX * 2 });
