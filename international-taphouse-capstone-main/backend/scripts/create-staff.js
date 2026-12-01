// Creates a staff login (or resets its password) for SITE_AUTH_MODE=local.
// Use it once to make the first manager account; after that the manager adds
// employees from the Staff portal.
//
//   node scripts/create-staff.js --email manager@example.com --name "Sam" --role manager
//
// The password is asked for in the terminal (or pass --password "...").

import readline from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { createPool } from '../src/db/pool.js';
import { hashPassword, newLocalUid, passwordProblem } from '../src/site/localAuth.js';
import { loadSiteConfig } from '../src/site/site.config.js';

const { values } = parseArgs({
  options: {
    email: { type: 'string' },
    name: { type: 'string' },
    role: { type: 'string', default: 'staff' },
    password: { type: 'string' },
  },
});

if (!values.email || !values.name || !['manager', 'staff'].includes(values.role)) {
  console.error('Usage: node scripts/create-staff.js --email <email> --name "<name>" --role manager|staff [--password "<password>"]');
  process.exit(1);
}

let password = values.password;
if (!password) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  password = await rl.question('Password (10+ characters): ');
  rl.close();
}
const problem = passwordProblem(password);
if (problem) {
  console.error(`Password ${problem}.`);
  process.exit(1);
}

const config = loadSiteConfig({ ...process.env, SITE_AUTH_MODE: 'local', NODE_ENV: 'development' });
const pool = createPool(config.databaseUrl);
const client = await pool.connect();
try {
  await client.query('BEGIN');
  const existing = await client.query('SELECT id FROM staff_users WHERE lower(email) = lower($1)', [values.email]);
  let id = existing.rows[0]?.id;
  if (id) {
    await client.query('UPDATE staff_users SET display_name = $2, role = $3, is_active = TRUE, deactivated_at = NULL WHERE id = $1', [
      id,
      values.name,
      values.role,
    ]);
    console.log(`Updated existing account #${id}.`);
  } else {
    const inserted = await client.query(
      'INSERT INTO staff_users (firebase_uid, email, display_name, role) VALUES ($1, $2, $3, $4) RETURNING id',
      [newLocalUid(), values.email, values.name, values.role],
    );
    id = inserted.rows[0].id;
    console.log(`Created ${values.role} account #${id}.`);
  }
  await client.query(
    `INSERT INTO staff_credentials (staff_user_id, password_hash) VALUES ($1, $2)
     ON CONFLICT (staff_user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash, password_changed_at = now()`,
    [id, await hashPassword(password)],
  );
  await client.query('COMMIT');
  console.log(`${values.email} can now sign in on the ${values.role === 'manager' ? 'Manager' : 'Employee'} sign-in screen.`);
} catch (err) {
  await client.query('ROLLBACK');
  console.error(err.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
