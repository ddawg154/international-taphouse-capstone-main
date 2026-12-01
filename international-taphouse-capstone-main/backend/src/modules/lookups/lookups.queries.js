// SQL for the three lookup lists. `table` and `columns` always come from the
// LOOKUPS config in lookups.schemas.js, never from a request; every value is
// a query parameter.

const select = ({ table, columns }) => `SELECT id, ${columns.join(', ')} FROM ${table}`;

export async function listRows(db, lookup, filters = {}) {
  const params = [];
  let where = '';
  if (filters.is_active !== undefined) {
    params.push(filters.is_active);
    where = 'WHERE is_active = $1';
  }
  const { rows } = await db.query(`${select(lookup)} ${where} ORDER BY name, id`, params);
  return rows;
}

export async function lockRow(client, lookup, id) {
  const { rows } = await client.query(`${select(lookup)} WHERE id = $1 FOR UPDATE`, [id]);
  return rows[0];
}

export async function findIdByName(db, { table }, name) {
  const { rows } = await db.query(`SELECT id FROM ${table} WHERE name = $1`, [name]);
  return rows[0]?.id;
}

export async function insertRow(client, lookup, row) {
  const { table, columns } = lookup;
  const placeholders = columns.map((_, index) => `$${index + 1}`).join(', ');
  const { rows } = await client.query(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})
     RETURNING id, ${columns.join(', ')}`,
    columns.map((column) => row[column]),
  );
  return rows[0];
}

export async function updateRow(client, lookup, id, row) {
  const { table, columns } = lookup;
  const assignments = columns.map((column, index) => `${column} = $${index + 2}`).join(', ');
  const { rows } = await client.query(
    `UPDATE ${table} SET ${assignments} WHERE id = $1
     RETURNING id, ${columns.join(', ')}`,
    [id, ...columns.map((column) => row[column])],
  );
  return rows[0];
}
