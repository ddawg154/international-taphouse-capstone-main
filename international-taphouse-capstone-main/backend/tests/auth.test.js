import express from 'express';
import request from 'supertest';
import { createDevVerifier } from '../src/auth/devVerifier.js';
import { loadConfig } from '../src/config.js';
import { authenticate, loadStaffUser, requireRole } from '../src/middleware/auth.js';
import { errorHandler } from '../src/middleware/errors.js';
import { createTestApp } from './helpers/app.js';
import { createStaffUser, createTestPool, resetDb } from './helpers/db.js';

const pool = createTestPool();
const app = createTestApp(pool);

beforeEach(() => resetDb(pool));
afterAll(() => pool.end());

const me = (token) => {
  const req = request(app).get('/api/v1/admin/me');
  return token ? req.set('authorization', `Bearer ${token}`) : req;
};

describe('staff authentication on /admin', () => {
  test('rejects a request with no token', async () => {
    const res = await me();
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('unauthorized');
  });

  test('rejects a token the verifier does not accept', async () => {
    expect((await me('garbage')).status).toBe(401);
  });

  test('rejects a valid token that has no staff_users row', async () => {
    const res = await me('dev:uid-nobody');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('forbidden');
  });

  test('rejects a deactivated staff member', async () => {
    await createStaffUser(pool, { is_active: false });
    expect((await me('dev:uid-staff')).status).toBe(403);
  });

  test('returns the staff record for an active staff member', async () => {
    const staff = await createStaffUser(pool);
    const res = await me('dev:uid-staff');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: staff.id,
      email: 'staff@example.test',
      display_name: 'Test Staff',
      role: 'staff',
    });
  });

  test('a role change applies on the next request with the same token', async () => {
    await createStaffUser(pool);
    expect((await me('dev:uid-staff')).body.role).toBe('staff');
    await pool.query("UPDATE staff_users SET role = 'manager' WHERE firebase_uid = 'uid-staff'");
    expect((await me('dev:uid-staff')).body.role).toBe('manager');
  });
});

describe('requireRole', () => {
  // No manager-only route exists yet, so mount one here to exercise the guard.
  const guarded = express();
  guarded.get(
    '/manager-only',
    authenticate(createDevVerifier('test')),
    loadStaffUser(pool),
    requireRole('manager'),
    (req, res) => res.json({ ok: true }),
  );
  guarded.use(errorHandler);

  const hit = (token) => request(guarded).get('/manager-only').set('authorization', `Bearer ${token}`);

  test('refuses a staff-role account', async () => {
    await createStaffUser(pool);
    expect((await hit('dev:uid-staff:mfa')).status).toBe(403);
  });

  test('refuses a manager who has not passed a second factor', async () => {
    await createStaffUser(pool, { role: 'manager' });
    const res = await hit('dev:uid-staff');
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/second/i);
  });

  test('allows a manager with a second factor', async () => {
    await createStaffUser(pool, { role: 'manager' });
    expect((await hit('dev:uid-staff:mfa')).status).toBe(200);
  });
});

describe('auth configuration', () => {
  const base = { DATABASE_URL: 'postgres://x/y' };

  test('refuses dev auth in production', () => {
    expect(() => loadConfig({ ...base, NODE_ENV: 'production', AUTH_MODE: 'dev' })).toThrow(/not allowed/);
    expect(() => createDevVerifier('production')).toThrow();
  });

  test('requires the service account when using Firebase auth', () => {
    expect(() => loadConfig({ ...base, AUTH_MODE: 'firebase' })).toThrow(/FIREBASE_SERVICE_ACCOUNT_JSON/);
  });
});
