import { createApp } from '../../src/app.js';
import { createDevVerifier } from '../../src/auth/devVerifier.js';

export const createTestApp = (pool) =>
  createApp({ pool, verifyToken: createDevVerifier('test'), corsOrigins: [] });
