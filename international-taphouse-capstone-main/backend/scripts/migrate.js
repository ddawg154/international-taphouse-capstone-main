import { loadConfig } from '../src/config.js';
import { runMigrations } from '../src/db/migrate.js';

const direction = process.argv[2] ?? 'up';
if (!['up', 'down'].includes(direction)) {
  console.error('Usage: node scripts/migrate.js [up|down]');
  process.exit(1);
}

const { databaseUrl } = loadConfig({ ...process.env, AUTH_MODE: 'dev', NODE_ENV: 'development' });
const applied = await runMigrations({ databaseUrl, direction, log: console.log });
console.log(applied.length ? `${direction}: ${applied.map((m) => m.name).join(', ')}` : 'Nothing to migrate.');
