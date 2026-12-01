import 'dotenv/config';
import { createPool } from '../../src/db/pool.js';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://itap:itap@localhost:5433/itap_test';

export const createTestPool = () => createPool(TEST_DATABASE_URL);

export async function resetDb(pool) {
  await pool.query(
    `TRUNCATE beer_ingredients, beers, ingredients, styles, breweries, audit_log, staff_users
     RESTART IDENTITY CASCADE`,
  );
}

// Row factories: each inserts one row with sensible defaults and returns it.

export async function createBrewery(pool, { name = 'Test Brewery', country_code = 'US' } = {}) {
  const { rows } = await pool.query(
    'INSERT INTO breweries (name, country_code) VALUES ($1, $2) RETURNING *',
    [name, country_code],
  );
  return rows[0];
}

export async function createStyle(pool, { name = 'Test Style' } = {}) {
  const { rows } = await pool.query('INSERT INTO styles (name) VALUES ($1) RETURNING *', [name]);
  return rows[0];
}

export async function createBeer(pool, overrides = {}) {
  const beer = {
    name: 'Test Beer',
    style_id: null,
    abv: 5.0,
    serving_type: 'draft',
    status: 'available',
    tap_number: null,
    ...overrides,
  };
  const { rows } = await pool.query(
    `INSERT INTO beers (name, brewery_id, style_id, abv, serving_type, status, tap_number, archived_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $6 = 'archived' THEN now() END)
     RETURNING *`,
    [beer.name, beer.brewery_id, beer.style_id, beer.abv, beer.serving_type, beer.status, beer.tap_number],
  );
  return rows[0];
}

export async function createStaffUser(pool, overrides = {}) {
  const user = {
    firebase_uid: 'uid-staff',
    email: 'staff@example.test',
    display_name: 'Test Staff',
    role: 'staff',
    is_active: true,
    ...overrides,
  };
  const { rows } = await pool.query(
    `INSERT INTO staff_users (firebase_uid, email, display_name, role, is_active)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [user.firebase_uid, user.email, user.display_name, user.role, user.is_active],
  );
  return rows[0];
}

export async function createIngredient(pool, { name = 'Test Ingredient', category = 'malt', is_active = true } = {}) {
  const { rows } = await pool.query(
    'INSERT INTO ingredients (name, category, is_active) VALUES ($1, $2, $3) RETURNING *',
    [name, category, is_active],
  );
  return rows[0];
}

export async function auditRows(pool) {
  const { rows } = await pool.query(
    'SELECT staff_user_id, action, entity_type, entity_id, changes FROM audit_log ORDER BY id',
  );
  return rows;
}
