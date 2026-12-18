import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';

let listenersBound = false;
let cachedSupportsTransactions = null;

function bindConnectionListeners() {
  if (listenersBound) return;
  listenersBound = true;

  mongoose.connection.on('error', (err) => {
    logger.error('MongoDB connection error', { message: err?.message });
  });

  mongoose.connection.on('disconnected', () => {
    cachedSupportsTransactions = null;
    logger.warn('MongoDB disconnected');
  });

  mongoose.connection.on('reconnected', () => {
    cachedSupportsTransactions = null;
    logger.info('MongoDB reconnected');
  });
}

export async function connectDB(uri = env.activeMongoUri) {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  mongoose.set('strictQuery', true);
  bindConnectionListeners();

  await mongoose.connect(uri, {
    maxPoolSize: env.MONGO_MAX_POOL_SIZE,
    minPoolSize: env.isTest ? 1 : env.MONGO_MIN_POOL_SIZE,
    serverSelectionTimeoutMS: env.isTest
      ? 5000
      : env.MONGO_SERVER_SELECTION_TIMEOUT_MS,
    socketTimeoutMS: env.MONGO_SOCKET_TIMEOUT_MS,
    connectTimeoutMS: env.MONGO_CONNECT_TIMEOUT_MS,
    heartbeatFrequencyMS: env.MONGO_HEARTBEAT_FREQUENCY_MS,
    autoIndex: !env.isProduction,
  });

  cachedSupportsTransactions = null;

  logger.info('MongoDB connected', {
    host: mongoose.connection.host,
    db: mongoose.connection.name,
  });

  return mongoose.connection;
}

export async function connectDBWithRetry(
  uri = env.activeMongoUri,
  {
    initialDelayMs = env.MONGO_RETRY_INITIAL_DELAY_MS,
    maxDelayMs = env.MONGO_RETRY_MAX_DELAY_MS,
    shouldStop = () => false,
  } = {}
) {
  let delay = initialDelayMs;
  while (!shouldStop()) {
    try {
      return await connectDB(uri);
    } catch (err) {
      logger.error('MongoDB connection failed, retrying...', {
        message: err?.message,
        retryInMs: delay,
      });
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay = Math.min(maxDelayMs, Math.round(delay * 1.8));
    }
  }
  return null;
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    cachedSupportsTransactions = null;
    logger.info('MongoDB disconnected');
  }
}

export function isDBConnected() {
  return mongoose.connection.readyState === 1;
}

async function supportsReplicaSetTransactions() {
  if (cachedSupportsTransactions !== null) {
    return cachedSupportsTransactions;
  }
  if (!isDBConnected() || !mongoose.connection.db) {
    return false;
  }
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    cachedSupportsTransactions = Boolean(hello?.setName || hello?.msg === 'isdbgrid');
  } catch {
    cachedSupportsTransactions = false;
  }
  return cachedSupportsTransactions;
}

/**
 * Execute `fn(session)` inside a MongoDB transaction when connected to a replica set
 * (e.g. MongoDB Atlas), and gracefully fall back to `fn(null)` on standalone local mongod.
 */
export async function withOptionalTransaction(fn) {
  const canTransact = await supportsReplicaSetTransactions();
  if (!canTransact) {
    return fn(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (err) {
    if (err?.code === 20 || /replica set|transaction numbers/i.test(err?.message || '')) {
      cachedSupportsTransactions = false;
      return fn(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}
