import { forbidden, unauthorized } from '../lib/errors.js';

// Step 1. verifyToken is injected: the Firebase verifier in production, the
// dev verifier in local development and tests. It resolves to
// { uid, secondFactor } or throws.
export function authenticate(verifyToken) {
  return async (req, res, next) => {
    const header = req.get('authorization') ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) return next(unauthorized());

    try {
      req.auth = await verifyToken(token);
    } catch {
      return next(unauthorized());
    }
    return next();
  };
}

// Step 2. The staff_users table, not the token, decides what the caller may
// do, so a deactivation or role change applies on the very next request.
export function loadStaffUser(pool) {
  return async (req, res, next) => {
    const { rows } = await pool.query(
      `SELECT id, firebase_uid, email, display_name, role, is_active
         FROM staff_users
        WHERE firebase_uid = $1`,
      [req.auth.uid],
    );
    const staffUser = rows[0];
    if (!staffUser || !staffUser.is_active) return next(forbidden('No active staff account'));

    req.staffUser = staffUser;
    return next();
  };
}

// Step 3. Any authenticated staff member passes requireRole('staff').
// Manager routes also require a second sign-in factor on the token.
export function requireRole(role) {
  return (req, res, next) => {
    if (role === 'manager') {
      if (req.staffUser.role !== 'manager') return next(forbidden('Manager role required'));
      if (!req.auth.secondFactor) return next(forbidden('Second sign-in factor required'));
    }
    return next();
  };
}
