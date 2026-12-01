import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// The draft board picture from the current iTap Columbia website
// ("Draft Menu" link on internationaltaphouse.com/columbia).
export const DEFAULT_DRAFT_BOARD_URL = 'http://69.28.91.151/itapcolumbia/columbia_1.jpg';

// Config for src/site/site.server.js. It reads the same variables as
// src/config.js plus the ones listed in src/site/README.md. Sign-in mode is
// SITE_AUTH_MODE (default "local"), separate from AUTH_MODE, so the original
// server (src/server.js, AUTH_MODE=dev|firebase) keeps working from the same .env.
// src/config.js itself is unchanged.
export function loadSiteConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const authMode = env.SITE_AUTH_MODE || 'local';

  if (!['local', 'dev', 'firebase'].includes(authMode)) {
    throw new Error(`SITE_AUTH_MODE must be "local", "dev" or "firebase", got "${authMode}"`);
  }
  if (authMode === 'dev' && nodeEnv === 'production') {
    throw new Error('SITE_AUTH_MODE=dev is not allowed when NODE_ENV=production');
  }
  if (!env.DATABASE_URL) throw new Error('Missing required environment variable DATABASE_URL');

  let sessionSecret = env.SESSION_SECRET ?? '';
  if (authMode === 'local' && sessionSecret.length < 32) {
    if (nodeEnv === 'production') {
      throw new Error('SESSION_SECRET must be set (32+ random characters) when SITE_AUTH_MODE=local in production');
    }
    sessionSecret = 'development-only-session-secret-do-not-use-in-production';
  }

  const refreshHour = Number(env.DRAFT_BOARD_REFRESH_HOUR ?? 11);
  if (!Number.isInteger(refreshHour) || refreshHour < 0 || refreshHour > 23) {
    throw new Error('DRAFT_BOARD_REFRESH_HOUR must be a whole hour from 0 to 23');
  }

  const staticDir = env.SITE_STATIC_DIR ?? path.resolve(here, '../../../frontend/dist');

  return {
    nodeEnv,
    port: Number(env.PORT ?? 3000),
    databaseUrl: env.DATABASE_URL,
    corsOrigins: (env.CORS_ORIGINS ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    authMode,
    sessionSecret,
    firebaseServiceAccountJson: env.FIREBASE_SERVICE_ACCOUNT_JSON ?? null,
    draftBoardUrl: env.DRAFT_BOARD_URL || DEFAULT_DRAFT_BOARD_URL,
    draftBoardRefreshHour: refreshHour,
    timeZone: env.SITE_TIME_ZONE || 'America/Chicago',
    triviaUrl: (env.TRIVIA_URL || 'http://localhost:5050').replace(/\/+$/, ''),
    staticDir,
    // Booking request emails (src/site/bookingEmail.js).
    bookingEmail: {
      to: env.BOOKING_EMAIL_TO || 'itaprsaylor@gmail.com',
      user: env.SMTP_USER || '',
      pass: (env.SMTP_PASS || '').replace(/\s+/g, ''),
      host: env.SMTP_HOST || 'smtp.gmail.com',
      port: Number(env.SMTP_PORT || 465),
    },
  };
}
