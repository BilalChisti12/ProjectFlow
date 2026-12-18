import { createApp } from './app.js';
import { connectDBWithRetry, disconnectDB } from './config/db.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { disconnectCache, getRedisClient } from './services/cache.service.js';

let server;
let shuttingDown = false;

async function startServer() {
  getRedisClient();

  const app = createApp();
  server = app.listen(env.PORT, () => {
    logger.info(`ProjectFlow API listening on port ${env.PORT}`, {
      env: env.NODE_ENV,
      storageDriver: env.STORAGE_DRIVER,
      trustProxy: env.TRUST_PROXY,
    });
  });

  // Exceed Render/ALB 60s idle connection timeout so keep-alive sockets don't race into 502s
  server.keepAliveTimeout = env.KEEP_ALIVE_TIMEOUT_MS;
  server.headersTimeout = Math.max(
    env.HEADERS_TIMEOUT_MS,
    env.KEEP_ALIVE_TIMEOUT_MS + 1000
  );

  // Connect MongoDB in background with retry so /api/health stays responsive (503 until ready)
  await connectDBWithRetry(env.activeMongoUri, {
    shouldStop: () => shuttingDown,
  });
}

async function shutdown(signal, exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`Received ${signal}, shutting down gracefully`);

  const forceTimer = setTimeout(() => {
    logger.error('Graceful shutdown timed out, forcing exit');
    process.exit(1);
  }, env.SHUTDOWN_GRACE_TIMEOUT_MS);
  if (typeof forceTimer.unref === 'function') {
    forceTimer.unref();
  }

  try {
    if (server) {
      await new Promise((resolve) => {
        server.close(resolve);
        if (typeof server.closeIdleConnections === 'function') {
          server.closeIdleConnections();
        }
      });
    }
    await Promise.allSettled([disconnectDB(), disconnectCache()]);
  } finally {
    clearTimeout(forceTimer);
    process.exit(exitCode);
  }
}

process.on('SIGINT', () => shutdown('SIGINT', 0));
process.on('SIGTERM', () => shutdown('SIGTERM', 0));
process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled Promise rejection', {
    message: reason instanceof Error ? reason.message : String(reason),
    stack: reason instanceof Error ? reason.stack : undefined,
  });
});
process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception', {
    message: err?.message,
    stack: err?.stack,
  });
  shutdown('uncaughtException', 1);
});

startServer().catch((err) => {
  logger.error('Failed to start server', { message: err.message, stack: err.stack });
  process.exit(1);
});
