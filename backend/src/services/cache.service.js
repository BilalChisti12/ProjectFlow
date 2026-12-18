import Redis from 'ioredis';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

const DEFAULT_MAX_LOCAL_ENTRIES = env.CACHE_LOCAL_MAX_ENTRIES;

class BoundedTtlCache {
  constructor(maxEntries = DEFAULT_MAX_LOCAL_ENTRIES) {
    this.maxEntries = maxEntries;
    this.map = new Map();
  }

  get(key) {
    const entry = this.map.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.map.delete(key);
      return null;
    }
    // Refresh insertion order for LRU eviction
    this.map.delete(key);
    this.map.set(key, entry);
    return entry.value;
  }

  set(key, value, ttlSeconds = 60) {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) {
        this.map.delete(oldestKey);
      }
    }
    this.map.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  delete(key) {
    this.map.delete(key);
  }

  deleteByPrefix(prefix) {
    for (const key of this.map.keys()) {
      if (key.startsWith(prefix)) {
        this.map.delete(key);
      }
    }
  }

  clear() {
    this.map.clear();
  }
}

const localCache = new BoundedTtlCache();
let redisClient = null;
let redisReady = false;
let redisInitAttempted = false;

export function getRedisClient() {
  if (!env.REDIS_URL || env.isTest) {
    return null;
  }

  if (!redisInitAttempted) {
    redisInitAttempted = true;
    try {
      redisClient = new Redis(env.REDIS_URL, {
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
        lazyConnect: false,
        retryStrategy(times) {
          return Math.min(times * 250, 5000);
        },
      });

      redisClient.on('ready', () => {
        redisReady = true;
        logger.info('Redis cache connected');
      });

      redisClient.on('error', (err) => {
        redisReady = false;
        logger.warn('Redis error, using in-memory fallback', { message: err?.message });
      });

      redisClient.on('close', () => {
        redisReady = false;
      });
    } catch (err) {
      logger.warn('Failed to initialize Redis client', { message: err?.message });
      redisClient = null;
      redisReady = false;
    }
  }

  return redisClient;
}

export function isRedisReady() {
  return Boolean(redisClient && redisReady);
}

export async function cacheGet(key) {
  const client = getRedisClient();
  if (client && redisReady) {
    try {
      const raw = await client.get(key);
      if (raw === null) return null;
      return JSON.parse(raw);
    } catch {
      // Fall through to local LRU cache
    }
  }
  return localCache.get(key);
}

export async function cacheSet(key, value, ttlSeconds = 60) {
  const client = getRedisClient();
  if (client && redisReady) {
    try {
      await client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
      return;
    } catch {
      // Fall back to local LRU only when Redis fails
    }
  }
  localCache.set(key, value, ttlSeconds);
}

export async function cacheDel(key) {
  localCache.delete(key);
  const client = getRedisClient();
  if (client && redisReady) {
    try {
      await client.del(key);
    } catch {
      // Ignore
    }
  }
}

export async function cacheDelPrefix(prefix) {
  localCache.deleteByPrefix(prefix);
  const client = getRedisClient();
  if (client && redisReady) {
    try {
      let cursor = '0';
      do {
        const [nextCursor, keys] = await client.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 100);
        cursor = nextCursor;
        if (keys.length > 0) {
          await client.del(...keys);
        }
      } while (cursor !== '0');
    } catch {
      // Ignore
    }
  }
}

export function clearLocalCache() {
  localCache.clear();
}

export async function disconnectCache() {
  localCache.clear();
  if (redisClient) {
    try {
      await redisClient.quit();
    } catch {
      redisClient.disconnect();
    }
    redisClient = null;
    redisReady = false;
    redisInitAttempted = false;
  }
}
