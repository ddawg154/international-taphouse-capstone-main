// Creates the shared Menu Editor login if it doesn't exist yet. It signs in
// with only a password, on the "Menu Editor" card of the staff sign-in page,
// and can only add, edit, and remove drinks (see src/site/menuEditor.js).
// start-website.command runs this every time; an existing account is left alone.
//
//   node scripts/create-menu-editor.js
//
// To change the password later: node scripts/create-staff.js --email menu-editor@itap.com --name "Menu Editor" --role staff

import { createPool } from '../src/db/pool.js';
import { hashPassword, newLocalUid, passwordProblem } from '../src/site/localAuth.js';
import { MENU_EDITOR_EMAIL } from '../src/site/menuEditor.js';
import { loadSiteConfig } from '../src/site/site.config.js';

const EMAIL = MENU_EDITOR_EMAIL;
const NAME = 'Menu Editor';
const PASSWORD = '500seadogs';

const problem = passwordProblem(PASSWORD);
if (problem) {
  console.error(`Menu Editor password ${problem}.`);
  process.exit(1);
}

const config = loadSiteConfig({ ...process.env, SITE_AUTH_MODE: 'local', NODE_ENV: 'development' });
const pool = createPool(config.databaseUrl);
const client = await pool.connect();
try {
  const existing = await client.query('SELECT id FROM staff_users WHERE lower(email) = lower($1)', [EMAIL]);
  if (existing.rows[0]) {
    console.log('The Menu Editor login already exists (left unchanged).');
  } else {
    await client.query('BEGIN');
    const inserted = await client.query(
      `INSERT INTO staff_users (firebase_uid, email, display_name, role) VALUES ($1, $2, $3, 'staff') RETURNING id`,
      [newLocalUid(), EMAIL, NAME],
    );
    await client.query('INSERT INTO staff_credentials (staff_user_id, password_hash) VALUES ($1, $2)', [
      inserted.rows[0].id,
      await hashPassword(PASSWORD),
    ]);
    await client.query('COMMIT');
    console.log('Created the Menu Editor login. Use the Menu Editor card on the staff sign-in page.');
  }
} catch (err) {
  await client.query('ROLLBACK').catch(() => {});
  console.error(err.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
