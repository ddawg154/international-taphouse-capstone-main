import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';

const migrationsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../migrations');

export async function runMigrations({ databaseUrl, direction = 'up', log = () => {} }) {
  return runner({
    databaseUrl,
    dir: migrationsDir,
    direction,
    // "up" applies everything pending; "down" rolls back one migration.
    count: direction === 'up' ? Infinity : 1,
    migrationsTable: 'pgmigrations',
    log,
  });
}
