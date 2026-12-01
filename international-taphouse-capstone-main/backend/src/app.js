import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { errorHandler, notFoundHandler } from './middleware/errors.js';
import { adminRoutes } from './modules/admin/admin.routes.js';
import { beersRoutes } from './modules/beers/beers.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';

// Builds the Express app from its dependencies. Nothing here reads the
// environment or opens a connection, so tests construct the same app with a
// test pool and the dev token verifier.
export function createApp({ pool, verifyToken, corsOrigins = [] }) {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: corsOrigins }));
  app.use(express.json({ limit: '100kb' }));

  const api = express.Router();
  api.use('/health', healthRoutes({ pool }));
  api.use('/beers', beersRoutes({ pool }));
  api.use('/admin', adminRoutes({ pool, verifyToken }));
  app.use('/api/v1', api);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
