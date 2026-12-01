// Local development and tests only. Accepts "dev:<firebase_uid>" and
// "dev:<firebase_uid>:mfa" in place of a Firebase ID token. config.js refuses
// to start with AUTH_MODE=dev in production, and this checks again.
export function createDevVerifier(nodeEnv) {
  if (nodeEnv === 'production') {
    throw new Error('The dev token verifier cannot be used in production');
  }

  return async function verifyToken(token) {
    const [prefix, uid, flag] = token.split(':');
    if (prefix !== 'dev' || !uid) throw new Error('Invalid dev token');
    return { uid, secondFactor: flag === 'mfa' };
  };
}
