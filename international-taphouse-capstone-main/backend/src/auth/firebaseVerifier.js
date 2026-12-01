// Production verifier. Not yet exercised: it needs iTap's Firebase project
// (spec §9). firebase-admin is imported lazily so development and tests do
// not load it.
export async function createFirebaseVerifier(serviceAccountJson) {
  const { initializeApp, cert } = await import('firebase-admin/app');
  const { getAuth } = await import('firebase-admin/auth');

  const app = initializeApp({ credential: cert(JSON.parse(serviceAccountJson)) });
  const auth = getAuth(app);

  return async function verifyToken(token) {
    const decoded = await auth.verifyIdToken(token);
    return {
      uid: decoded.uid,
      secondFactor: Boolean(decoded.firebase?.sign_in_second_factor),
    };
  };
}
