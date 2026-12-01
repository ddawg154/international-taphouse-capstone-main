import { createApp } from './app.js';
import { createDevVerifier } from './auth/devVerifier.js';
import { createFirebaseVerifier } from './auth/firebaseVerifier.js';
import { loadConfig } from './config.js';
import { createPool } from './db/pool.js';

const config = loadConfig();
const pool = createPool(config.databaseUrl);

const verifyToken =
  config.authMode === 'dev'
    ? createDevVerifier(config.nodeEnv)
    : await createFirebaseVerifier(config.firebaseServiceAccountJson);

const app = createApp({ pool, verifyToken, corsOrigins: config.corsOrigins });

const server = app.listen(config.port, () => {
  console.log(`iTap API listening on port ${config.port} (auth: ${config.authMode})`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  });
}
