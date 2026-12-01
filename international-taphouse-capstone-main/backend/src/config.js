import 'dotenv/config';

function required(env, name) {
  const value = env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

export function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const authMode = env.AUTH_MODE ?? 'firebase';

  if (!['dev', 'firebase'].includes(authMode)) {
    throw new Error(`AUTH_MODE must be "dev" or "firebase", got "${authMode}"`);
  }
  if (authMode === 'dev' && nodeEnv === 'production') {
    throw new Error('AUTH_MODE=dev is not allowed when NODE_ENV=production');
  }

  return {
    nodeEnv,
    port: Number(env.PORT ?? 3000),
    databaseUrl: required(env, 'DATABASE_URL'),
    corsOrigins: (env.CORS_ORIGINS ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    authMode,
    firebaseServiceAccountJson:
      authMode === 'firebase' ? required(env, 'FIREBASE_SERVICE_ACCOUNT_JSON') : null,
  };
}
