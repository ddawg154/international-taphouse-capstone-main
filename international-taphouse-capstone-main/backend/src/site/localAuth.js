// Password logins for SITE_AUTH_MODE=local.
//
// The team plan (spec §5) is Firebase Authentication. Until iTap's Firebase
// project exists, this gives every staff member and the manager their own
// email + password, checked against staff_credentials. It plugs into the
// existing middleware unchanged: createLocalVerifier() returns the same
// { uid, secondFactor } shape as the dev and Firebase verifiers, and uid is
// the staff_users.firebase_uid that loadStaffUser() already looks up.
//
// Uses only node:crypto, so no new dependency.

import crypto from 'node:crypto';

const SCRYPT = { N: 16384, r: 8, p: 1, keyLength: 64 };
const TOKEN_HOURS = 12;

const b64url = (buf) => Buffer.from(buf).toString('base64url');

function scrypt(password, salt, { N, r, p, keyLength }) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keyLength, { N, r, p, maxmem: 64 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password, stored) {
  const [scheme, N, r, p, salt, hash] = String(stored).split('$');
  if (scheme !== 'scrypt') return false;
  const expected = Buffer.from(hash, 'base64');
  const key = await scrypt(password, Buffer.from(salt, 'base64'), {
    N: Number(N),
    r: Number(r),
    p: Number(p),
    keyLength: expected.length,
  });
  return key.length === expected.length && crypto.timingSafeEqual(key, expected);
}

// Rules shown on the staff screens too.
export function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < 10) return 'must be at least 10 characters';
  if (password.length > 200) return 'must be at most 200 characters';
  return null;
}

function sign(secret, body) {
  return b64url(crypto.createHmac('sha256', secret).update(body).digest());
}

// token = base64url(JSON payload) + "." + base64url(HMAC-SHA256)
// `pwv` is the password version (staff_credentials.password_changed_at in
// microseconds) at sign-in, so a token dies as soon as the password changes.
export function issueToken(secret, { uid, pwv }, now = Date.now()) {
  const payload = { uid, pwv: String(pwv), iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + TOKEN_HOURS * 3600 };
  const body = b64url(JSON.stringify(payload));
  return { token: `${body}.${sign(secret, body)}`, expiresAt: new Date(payload.exp * 1000).toISOString() };
}

export function readToken(secret, token, now = Date.now()) {
  const [body, mac] = String(token).split('.');
  if (!body || !mac) throw new Error('Malformed token');
  const expected = Buffer.from(sign(secret, body));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) {
    throw new Error('Bad signature');
  }
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  if (typeof payload.uid !== 'string' || typeof payload.pwv !== 'string' || !Number.isInteger(payload.exp)) {
    throw new Error('Bad payload');
  }
  if (payload.exp * 1000 <= now) throw new Error('Expired');
  return payload;
}

// SQL expression for the password version carried in tokens.
export const PASSWORD_VERSION_SQL = `(extract(epoch FROM c.password_changed_at) * 1000000)::bigint::text`;

// A token stops working when the password is changed after it was issued.
// Deactivation is already handled on every request by loadStaffUser().
export function createLocalVerifier({ pool, secret }) {
  return async function verifyToken(token) {
    const payload = readToken(secret, token);
    const { rows } = await pool.query(
      `SELECT ${PASSWORD_VERSION_SQL} AS pwv
         FROM staff_users u
         JOIN staff_credentials c ON c.staff_user_id = u.id
        WHERE u.firebase_uid = $1`,
      [payload.uid],
    );
    if (!rows[0]) throw new Error('No local login');
    if (rows[0].pwv !== payload.pwv) throw new Error('Password changed since sign-in');
    // No second factor in local mode; see README "Manager second factor".
    return { uid: payload.uid, secondFactor: false, method: 'local' };
  };
}

export function newLocalUid() {
  return `local:${crypto.randomUUID()}`;
}
