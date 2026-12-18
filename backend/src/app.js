import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { isDBConnected } from './config/db.js';
import { env, isOriginAllowed } from './config/env.js';
import { requireAuth, requirePasswordUpdated } from './middleware/auth.middleware.js';
import { csrfProtection } from './middleware/csrf.middleware.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import { apiRateLimiter, userApiRateLimiter } from './middleware/rateLimit.middleware.js';
import { requestContext } from './middleware/requestContext.middleware.js';
import authRoutes from './routes/auth.routes.js';
import internalRoutes from './routes/internal.routes.js';
import workspaceRoutes from './routes/workspace.routes.js';
import { AppError } from './utils/AppError.js';

export function createApp() {
  const app = express();

  if (env.TRUST_PROXY > 0) {
    app.set('trust proxy', env.TRUST_PROXY);
  }

  app.use(requestContext);
  app.use(helmet());
  app.use(
    compression({
      filter: (req, res) => {
        if (req.headers['x-no-compression']) return false;
        return compression.filter(req, res);
      },
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (isOriginAllowed(origin)) {
          return callback(null, true);
        }
        return callback(new AppError('Origin not allowed by CORS', 403, 'CORS_FORBIDDEN'));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: env.REQUEST_BODY_LIMIT }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    const connected = isDBConnected();
    if (!connected) {
      return res.status(503).json({ status: 'degraded', db: 'disconnected' });
    }
    return res.status(200).json({ status: 'ok', db: 'connected' });
  });

  app.use('/api/internal', internalRoutes);
  app.use('/api', apiRateLimiter, csrfProtection);
  app.use('/api/auth', authRoutes);
  app.use(
    '/api/workspaces',
    requireAuth,
    requirePasswordUpdated,
    userApiRateLimiter,
    workspaceRoutes
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
