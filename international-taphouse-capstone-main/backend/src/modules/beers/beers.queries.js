// All SQL for beers lives here. Values are always passed as parameters; the
// only strings built in code are fixed column comparisons.
//
// Every function takes `db`, which is the pool for single statements or a
// transaction client when called from beers.service.js.

const escapeLike = (text) => text.replace(/[\\%_]/g, '\\$&');

function buildFilters({ status, serving_type, style_id, brewery_id, country_code, q, details_complete }) {
  const where = [];
  const params = [];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replaceAll('?', `$${params.length}`));
  };

  add('b.status = ?', status);
  if (serving_type) add('b.serving_type = ?', serving_type);
  if (style_id) add('b.style_id = ?', style_id);
  if (brewery_id) add('b.brewery_id = ?', brewery_id);
  if (country_code) add('br.country_code = ?', country_code);
  if (details_complete !== undefined) add('b.details_complete = ?', details_complete);
  if (q) {
    // Substring match, plus trigram word similarity so near-misses
    // ("hefeweisen") still find the beer.
    params.push(`%${escapeLike(q)}%`, q);
    const like = `$${params.length - 1}`;
    const raw = `$${params.length}`;
    where.push(`(b.name ILIKE ${like} OR br.name ILIKE ${like} OR ${raw} <% b.name OR ${raw} <% br.name)`);
  }

  return { whereSql: where.join(' AND '), params };
}

const FROM = `
  FROM beers b
  JOIN breweries br ON br.id = b.brewery_id
  LEFT JOIN styles s ON s.id = b.style_id`;

// Only what a menu row shows, to keep the payload small. The staff list
// (admin: true) adds the two columns the CMS needs.
export async function listBeers(db, filters, { admin = false } = {}) {
  const { whereSql, params } = buildFilters(filters);

  const count = await db.query(`SELECT count(*) AS total ${FROM} WHERE ${whereSql}`, params);

  const { rows } = await db.query(
    `SELECT b.id,
            b.name,
            br.name            AS brewery_name,
            s.name             AS style_name,
            br.country_code,
            b.abv::float8      AS abv,
            b.serving_type,
            b.tap_number
            ${admin ? ', b.status, b.details_complete' : ''}
     ${FROM}
     WHERE ${whereSql}
     ORDER BY (b.serving_type = 'draft') DESC, b.tap_number NULLS LAST, b.name, b.id
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, filters.limit, filters.offset],
  );

  return { beers: rows, total: count.rows[0].total };
}

// The full beer object from spec §4.1, or undefined.
export async function getBeerById(db, id) {
  const { rows } = await db.query(
    `SELECT b.id,
            b.name,
            json_build_object('id', br.id, 'name', br.name, 'country_code', br.country_code) AS brewery,
            CASE WHEN s.id IS NULL THEN NULL
                 ELSE json_build_object('id', s.id, 'name', s.name) END AS style,
            b.abv::float8 AS abv,
            b.serving_type,
            b.status,
            b.tap_number,
            COALESCE(
              (SELECT json_agg(json_build_object('id', i.id, 'name', i.name, 'category', i.category)
                               ORDER BY i.name)
                 FROM beer_ingredients bi
                 JOIN ingredients i ON i.id = bi.ingredient_id
                WHERE bi.beer_id = b.id),
              '[]'::json) AS ingredients,
            b.history,
            b.details_complete
     ${FROM}
     WHERE b.id = $1`,
    [id],
  );
  return rows[0];
}

const ROW_COLUMNS = `id, name, brewery_id, style_id, abv::float8 AS abv, history,
                     serving_type, status, tap_number, details_complete`;

// Locks the beer row for the rest of the transaction and returns it with its
// current ingredient ids, or undefined.
export async function lockBeer(client, id) {
  const { rows } = await client.query(`SELECT ${ROW_COLUMNS} FROM beers WHERE id = $1 FOR UPDATE`, [id]);
  const beer = rows[0];
  if (!beer) return undefined;

  const ingredients = await client.query(
    'SELECT ingredient_id FROM beer_ingredients WHERE beer_id = $1 ORDER BY ingredient_id',
    [id],
  );
  beer.ingredient_ids = ingredients.rows.map((row) => row.ingredient_id);
  return beer;
}

export async function lockBeerOnTap(client, tapNumber) {
  const { rows } = await client.query(
    `SELECT ${ROW_COLUMNS} FROM beers WHERE tap_number = $1 FOR UPDATE`,
    [tapNumber],
  );
  return rows[0];
}

export async function findBeerId(db, { brewery_id, name, serving_type }) {
  const { rows } = await db.query(
    'SELECT id FROM beers WHERE brewery_id = $1 AND name = $2 AND serving_type = $3',
    [brewery_id, name, serving_type],
  );
  return rows[0]?.id;
}

export async function breweryExists(db, id) {
  const { rowCount } = await db.query('SELECT 1 FROM breweries WHERE id = $1', [id]);
  return rowCount > 0;
}

export async function styleExists(db, id) {
  const { rowCount } = await db.query('SELECT 1 FROM styles WHERE id = $1', [id]);
  return rowCount > 0;
}

// [{ id, is_active }] for the ids that exist.
export async function findIngredients(db, ids) {
  const { rows } = await db.query('SELECT id, is_active FROM ingredients WHERE id = ANY($1::bigint[])', [ids]);
  return rows;
}

export async function insertBeer(client, beer, staffUserId) {
  const { rows } = await client.query(
    `INSERT INTO beers (name, brewery_id, style_id, abv, history, serving_type, details_complete, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [
      beer.name,
      beer.brewery_id,
      beer.style_id,
      beer.abv,
      beer.history,
      beer.serving_type,
      beer.details_complete,
      staffUserId,
    ],
  );
  return rows[0].id;
}

export async function updateBeerDetails(client, id, beer, staffUserId) {
  await client.query(
    `UPDATE beers
        SET name = $2, brewery_id = $3, style_id = $4, abv = $5, history = $6,
            serving_type = $7, details_complete = $8, updated_at = now(), updated_by = $9
      WHERE id = $1`,
    [
      id,
      beer.name,
      beer.brewery_id,
      beer.style_id,
      beer.abv,
      beer.history,
      beer.serving_type,
      beer.details_complete,
      staffUserId,
    ],
  );
}

export async function replaceBeerIngredients(client, beerId, ingredientIds) {
  await client.query('DELETE FROM beer_ingredients WHERE beer_id = $1', [beerId]);
  if (ingredientIds.length === 0) return;
  await client.query(
    `INSERT INTO beer_ingredients (beer_id, ingredient_id)
     SELECT $1, unnest($2::bigint[])`,
    [beerId, ingredientIds],
  );
}

// The one statement that moves a beer between on-tap, available, and
// archived. archived_at follows status, as the table constraint requires.
export async function setBeerLifecycle(client, id, { status, tapNumber }, staffUserId) {
  await client.query(
    `UPDATE beers
        SET status = $2,
            tap_number = $3,
            archived_at = CASE WHEN $2 = 'archived' THEN now() END,
            updated_at = now(),
            updated_by = $4
      WHERE id = $1`,
    [id, status, tapNumber, staffUserId],
  );
}
