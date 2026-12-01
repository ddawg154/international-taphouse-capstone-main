// Prints what the database the website uses actually contains, to debug the
// menu and sign-in.  Run from backend/:   node scripts/check-setup.js
import { createPool } from '../src/db/pool.js';
import { verifyPassword } from '../src/site/localAuth.js';
import { MENU_EDITOR_EMAIL } from '../src/site/menuEditor.js';
import { loadSiteConfig } from '../src/site/site.config.js';

const config = loadSiteConfig({ ...process.env, NODE_ENV: 'development' });
const url = new URL(config.databaseUrl);
console.log(`Database: ${url.hostname}:${url.port || 5432}${url.pathname}   Sign-in mode (SITE_AUTH_MODE): ${config.authMode}`);

const pool = createPool(config.databaseUrl);
try {
  const counts = await pool.query(
    'SELECT serving_type, status, count(*)::int AS n FROM beers GROUP BY 1, 2 ORDER BY 1, 2',
  );
  console.log('Drinks:', counts.rows.map((r) => `${r.serving_type}/${r.status}: ${r.n}`).join(', ') || 'none');
  const login = await pool.query(
    `SELECT u.email, u.role, u.is_active, c.password_hash
       FROM staff_users u LEFT JOIN staff_credentials c ON c.staff_user_id = u.id
      WHERE lower(u.email) = $1`,
    [MENU_EDITOR_EMAIL],
  );
  const m = login.rows[0];
  if (!m) console.log('Menu Editor login: MISSING');
  else {
    const ok = m.password_hash ? await verifyPassword('500seadogs', m.password_hash) : false;
    console.log(`Menu Editor login: found (role ${m.role}, active ${m.is_active}), password 500seadogs ${ok ? 'MATCHES' : 'does NOT match'}`);
  }
} catch (err) {
  console.error('Error:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
