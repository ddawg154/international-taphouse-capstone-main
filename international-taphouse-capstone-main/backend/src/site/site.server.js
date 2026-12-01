// Entry point for the full iTap website: `node src/site/site.server.js`.
//
// It builds the existing API with createApp() from src/app.js, unchanged, and
// wraps it in an outer Express app that adds:
//   - the routes in site.routes.js (booking, view tracking, analytics,
//     beer detail, menu filters, staff accounts, password sign-in, draft board)
//   - the built website from frontend/dist, if it has been built
//
// src/server.js still runs the original API on its own.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { createApp } from '../app.js';
import { createDevVerifier } from '../auth/devVerifier.js';
import { createFirebaseVerifier } from '../auth/firebaseVerifier.js';
import { createPool } from '../db/pool.js';
import { errorHandler, notFoundHandler } from '../middleware/errors.js';
import { createLocalVerifier } from './localAuth.js';
import { loadSiteConfig } from './site.config.js';
import { siteAdminRoutes, sitePublicRoutes } from './site.routes.js';

export async function createSiteApp({ pool, config, verifyToken }) {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);

  const origin = (url) => {
    try {
      return new URL(url).origin;
    } catch {
      return null;
    }
  };

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'img-src': ["'self'", 'data:', 'https://static.wixstatic.com', origin(config.draftBoardUrl)].filter(Boolean),
          'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          'font-src': ["'self'", 'data:', 'https://fonts.gstatic.com'],
          // The Drink Finder quiz page keeps its script inline.
          'script-src': ["'self'", "'unsafe-inline'"],
          // The trivia "Admin" button posts the host password to the trivia app.
          'form-action': ["'self'", origin(config.triviaUrl)].filter(Boolean),
          // The trivia app and draft board run over plain http on the bar's network.
          'upgrade-insecure-requests': null,
        },
      },
    }),
  );
  app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/v1', sitePublicRoutes({ pool, config }));
  app.use('/api/v1/admin', siteAdminRoutes({ pool, verifyToken, config }));

  // Everything else under /api goes to the existing API, exactly as built.
  const api = createApp({ pool, verifyToken, corsOrigins: config.corsOrigins });
  app.use((req, res, next) => (req.path.startsWith('/api/') ? api(req, res, next) : next()));

  // The website (frontend/dist), with every non-file path sent to the app.
  const indexHtml = path.join(config.staticDir, 'index.html');
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(config.staticDir, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/).*/, (req, res) => {
      res.set('Cache-Control', 'no-cache');
      res.sendFile(indexHtml);
    });
  } else {
    console.warn(`No website build at ${config.staticDir}. Run "npm run build" in frontend/ to serve it here.`);
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

async function chooseVerifier(config, pool) {
  if (config.authMode === 'local') return createLocalVerifier({ pool, secret: config.sessionSecret });
  if (config.authMode === 'dev') return createDevVerifier(config.nodeEnv);
  if (!config.firebaseServiceAccountJson) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is required when SITE_AUTH_MODE=firebase');
  return createFirebaseVerifier(config.firebaseServiceAccountJson);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const config = loadSiteConfig();
  const pool = createPool(config.databaseUrl);
  const verifyToken = await chooseVerifier(config, pool);
  const app = await createSiteApp({ pool, config, verifyToken });

  const server = app.listen(config.port, () => {
    console.log(`iTap website + API on http://localhost:${config.port} (auth: ${config.authMode})`);
  });

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      server.close(async () => {
        await pool.end();
        process.exit(0);
      });
    });
  }
}
