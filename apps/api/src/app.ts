import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import pinoHttp from 'pino-http';
import { config } from './config';
import { logger } from './logger';
import { requireAuth } from './middleware/auth';
import { errorHandler, notFound } from './middleware/error';
import { analyticsRouter } from './routes/analytics';
import { audioRouter } from './routes/audio';
import { authRouter } from './routes/auth';
import { conversationsRouter } from './routes/conversations';
import { decisionsRouter, tasksRouter } from './routes/intel';

export function createApp() {
  const app = express();
  const skip = () => config.NODE_ENV === 'test';
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: config.CLIENT_ORIGIN, credentials: true }));
  app.use(pinoHttp({
    logger,
    // Audio links carry a bearer-style token in the path: never log it.
    serializers: { req: (r) => ({ method: r.method, url: String(r.url).replace(/(\/api\/audio\/)[^/?]+/, '$1[redacted]') }) },
  }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false, skip }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'vaani-api' }));
  app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, skip }), authRouter);
  app.use('/api/audio', audioRouter);
  app.use('/api/conversations', requireAuth, conversationsRouter);
  app.use('/api/analytics', requireAuth, analyticsRouter);
  app.use('/api/tasks', requireAuth, tasksRouter);
  app.use('/api/decisions', requireAuth, decisionsRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
