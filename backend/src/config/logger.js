import { env } from './env.js';

function sanitizeMeta(meta) {
  if (meta === undefined || meta === null) return undefined;
  if (meta instanceof Error) {
    return {
      name: meta.name,
      message: meta.message,
      stack: meta.stack,
    };
  }
  return meta;
}

function formatLog(level, message, meta) {
  const timestamp = new Date().toISOString();
  const cleanMeta = sanitizeMeta(meta);

  if (env.isProduction) {
    return JSON.stringify({
      timestamp,
      level,
      message,
      ...(cleanMeta && typeof cleanMeta === 'object' ? cleanMeta : cleanMeta !== undefined ? { meta: cleanMeta } : {}),
    });
  }

  if (cleanMeta !== undefined) {
    return `[${timestamp}] ${level.toUpperCase()}: ${message} ${JSON.stringify(cleanMeta)}`;
  }
  return `[${timestamp}] ${level.toUpperCase()}: ${message}`;
}

export const logger = {
  info(message, meta) {
    if (!env.isTest) {
      console.log(formatLog('info', message, meta));
    }
  },
  warn(message, meta) {
    if (!env.isTest) {
      console.warn(formatLog('warn', message, meta));
    }
  },
  error(message, meta) {
    console.error(formatLog('error', message, meta));
  },
};
