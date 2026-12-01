// Creates the site's three logins if they don't exist yet:
//   Manager      itaprsaylor@gmail.com   (Manager card: email + password)
//   Employee     employee@itap.com       (Employee card: password only)
//   Menu Editor  menu-editor@itap.com    (Menu Editor card: password only)
// All three start with the password below. start-website.command runs this
// every time; an existing login is never changed, so a password changed later
// stays changed. To reset one:
//   node scripts/create-staff.js --email <email> --name "<name>" --role manager|staff
//
//   node scripts/create-default-logins.js

import { createPool } from '../src/db/pool.js';
import { hashPassword, newLocalUid, verifyPassword } from '../src/site/localAuth.js';
import { MENU_EDITOR_EMAIL, SHARED_EMPLOYEE_EMAIL } from '../src/site/menuEditor.js';
import { loadSiteConfig } from '../src/site/site.config.js';

const PASSWORD = '500seadogs';
const LOGINS = [
  { email: 'itaprsaylor@gmail.com', name: 'Manager', role: 'manager' },
  { email: SHARED_EMPLOYEE_EMAIL, name: 'Employee', role: 'staff' },
  { email: MENU_EDITOR_EMAIL, name: 'Menu Editor', role: 'staff' },
];

const config = loadSiteConfig({ ...process.env, SITE_AUTH_MODE: 'local', NODE_ENV: 'development' });
const pool = createPool(config.databaseUrl);
const client = await pool.connect();
try {
  for (const l of LOGINS) {
    const existing = await client.query(
      `SELECT u.id, u.role, c.password_hash FROM staff_users u
         LEFT JOIN staff_credentials c ON c.staff_user_id = u.id
        WHERE lower(u.email) = lower($1)`,
      [l.email],
    );
    const row = existing.rows[0];
    if (row) {
      const same = row.password_hash ? await verifyPassword(PASSWORD, row.password_hash) : false;
      console.log(`${l.name} login (${l.email}): already exists${same ? '' : ', with a different password (left unchanged)'}.`);
      if (row.role !== l.role) console.log(`  Note: it is a ${row.role} account, not ${l.role}.`);
      continue;
    }
    await client.query('BEGIN');
    const inserted = await client.query(
      'INSERT INTO staff_users (firebase_uid, email, display_name, role) VALUES ($1, $2, $3, $4) RETURNING id',
      [newLocalUid(), l.email, l.name, l.role],
    );
    await client.query('INSERT INTO staff_credentials (staff_user_id, password_hash) VALUES ($1, $2)', [
      inserted.rows[0].id,
      await hashPassword(PASSWORD),
    ]);
    await client.query('COMMIT');
    console.log(`${l.name} login (${l.email}): created.`);
  }
} catch (err) {
  await client.query('ROLLBACK').catch(() => {});
  console.error(err.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
