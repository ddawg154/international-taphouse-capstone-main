import pg from 'pg';

// BIGINT (int8) arrives as a string by default. Ids and counts in this system
// are far below Number.MAX_SAFE_INTEGER, so hand them to callers as numbers.
pg.types.setTypeParser(pg.types.builtins.INT8, (value) => Number.parseInt(value, 10));

export function createPool(databaseUrl) {
  return new pg.Pool({ connectionString: databaseUrl });
}
