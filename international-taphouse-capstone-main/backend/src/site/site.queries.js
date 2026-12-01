// All SQL for src/site lives here. Every value is a query parameter.

import { PASSWORD_VERSION_SQL } from './localAuth.js';

// ---------- Menu ----------

// The styles and countries that have at least one beer in the given list,
// for the menu's filter controls (spec §4.1 GET /menu/filters).
export async function menuFilters(db, { status, serving_type }) {
  const params = [status, serving_type ?? null];
  const where = `b.status = $1 AND ($2::text IS NULL OR b.serving_type = $2)`;
  const styles = await db.query(
    `SELECT DISTINCT s.id, s.name
       FROM beers b JOIN styles s ON s.id = b.style_id
      WHERE ${where}
      ORDER BY s.name`,
    params,
  );
  const countries = await db.query(
    `SELECT DISTINCT br.country_code
       FROM beers b JOIN breweries br ON br.id = b.brewery_id
      WHERE ${where}
      ORDER BY br.country_code`,
    params,
  );
  return { styles: styles.rows, countries: countries.rows.map((row) => row.country_code) };
}

// ---------- View events ----------

// Returns false when the beer does not exist. A repeat (same visit, same
// beer) is ignored by the unique constraint.
export async function insertViewEvent(db, { beer_id, visit_id }) {
  const { rowCount } = await db.query('SELECT 1 FROM beers WHERE id = $1', [beer_id]);
  if (rowCount === 0) return false;
  await db.query(
    `INSERT INTO view_events (beer_id, visit_id) VALUES ($1, $2)
     ON CONFLICT ON CONSTRAINT view_events_visit_beer_key DO NOTHING`,
    [beer_id, visit_id],
  );
  return true;
}

// Dates are whole days in the bar's time zone, `to` inclusive.
export async function topBeers(db, { from, to, limit, timeZone }) {
  const range = `v.viewed_at >= ($1::date)::timestamp AT TIME ZONE $3
             AND v.viewed_at <  (($2::date) + 1)::timestamp AT TIME ZONE $3`;
  const beers = await db.query(
    `SELECT b.id, b.name, br.name AS brewery_name, s.name AS style_name,
            b.serving_type, b.status, b.tap_number, count(*)::int AS views
       FROM view_events v
       JOIN beers b ON b.id = v.beer_id
       JOIN breweries br ON br.id = b.brewery_id
       LEFT JOIN styles s ON s.id = b.style_id
      WHERE ${range}
      GROUP BY b.id, br.name, s.name
      ORDER BY views DESC, b.name
      LIMIT $4`,
    [from, to, timeZone, limit],
  );
  const daily = await db.query(
    `SELECT to_char((v.viewed_at AT TIME ZONE $3)::date, 'YYYY-MM-DD') AS day, count(*)::int AS views
       FROM view_events v
      WHERE ${range}
      GROUP BY 1 ORDER BY 1`,
    [from, to, timeZone],
  );
  const total = daily.rows.reduce((sum, row) => sum + row.views, 0);
  return { beers: beers.rows, daily: daily.rows, total_views: total };
}

// ---------- Bookings ----------

export async function insertBooking(db, b) {
  const { rows } = await db.query(
    `INSERT INTO booking_requests
       (event_date, start_time, party_size, event_type, contact_name, contact_email, contact_phone, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [b.event_date, b.start_time, b.party_size, b.event_type, b.contact_name, b.contact_email, b.contact_phone, b.notes],
  );
  return rows[0].id;
}

const BOOKING_COLUMNS = `r.id, to_char(r.event_date, 'YYYY-MM-DD') AS event_date,
  to_char(r.start_time, 'HH24:MI') AS start_time, r.party_size, r.event_type,
  r.contact_name, r.contact_email, r.contact_phone, r.notes, r.status,
  r.created_at, r.updated_at, u.display_name AS handled_by_name`;

export async function listBookings(db, { status, when, limit, offset, today }) {
  const params = [status ?? null, when, today];
  const where = `($1::text IS NULL OR r.status = $1)
    AND ($2 = 'all' OR ($2 = 'upcoming' AND r.event_date >= $3::date) OR ($2 = 'past' AND r.event_date < $3::date))`;
  const count = await db.query(`SELECT count(*)::int AS total FROM booking_requests r WHERE ${where}`, params);
  const { rows } = await db.query(
    `SELECT ${BOOKING_COLUMNS}
       FROM booking_requests r
       LEFT JOIN staff_users u ON u.id = r.handled_by
      WHERE ${where}
      ORDER BY CASE WHEN $2 = 'past' THEN NULL ELSE r.event_date END ASC NULLS LAST,
               r.event_date DESC, r.start_time, r.id
      LIMIT $4 OFFSET $5`,
    [...params, limit, offset],
  );
  return { booking_requests: rows, total: count.rows[0].total };
}

export async function lockBooking(client, id) {
  const { rows } = await client.query('SELECT id, status FROM booking_requests WHERE id = $1 FOR UPDATE', [id]);
  return rows[0];
}

export async function setBookingStatus(client, id, status, staffUserId) {
  await client.query(
    'UPDATE booking_requests SET status = $2, handled_by = $3, updated_at = now() WHERE id = $1',
    [id, status, staffUserId],
  );
}

export async function getBooking(db, id) {
  const { rows } = await db.query(
    `SELECT ${BOOKING_COLUMNS} FROM booking_requests r LEFT JOIN staff_users u ON u.id = r.handled_by WHERE r.id = $1`,
    [id],
  );
  return rows[0];
}

// ---------- Staff accounts and logins ----------

export async function findLogin(db, email) {
  const { rows } = await db.query(
    `SELECT u.id, u.firebase_uid, u.email, u.display_name, u.role, u.is_active, c.password_hash,
            ${PASSWORD_VERSION_SQL} AS pwv
       FROM staff_users u
       LEFT JOIN staff_credentials c ON c.staff_user_id = u.id
      WHERE lower(u.email) = lower($1)`,
    [email],
  );
  return rows[0];
}

export async function getPasswordHash(db, staffUserId) {
  const { rows } = await db.query('SELECT password_hash FROM staff_credentials WHERE staff_user_id = $1', [staffUserId]);
  return rows[0]?.password_hash;
}

const STAFF_COLUMNS = `u.id, u.email, u.display_name, u.role, u.is_active, u.deactivated_at, u.created_at,
  (c.staff_user_id IS NOT NULL) AS has_password`;

export async function listStaff(db) {
  const { rows } = await db.query(
    `SELECT ${STAFF_COLUMNS}
       FROM staff_users u LEFT JOIN staff_credentials c ON c.staff_user_id = u.id
      ORDER BY u.is_active DESC, u.role, u.display_name`,
  );
  return rows;
}

export async function getStaff(db, id) {
  const { rows } = await db.query(
    `SELECT ${STAFF_COLUMNS} FROM staff_users u LEFT JOIN staff_credentials c ON c.staff_user_id = u.id WHERE u.id = $1`,
    [id],
  );
  return rows[0];
}

export async function lockStaff(client, id) {
  const { rows } = await client.query(
    'SELECT id, email, display_name, role, is_active FROM staff_users WHERE id = $1 FOR UPDATE',
    [id],
  );
  return rows[0];
}

export async function findStaffIdByEmail(db, email) {
  const { rows } = await db.query('SELECT id FROM staff_users WHERE lower(email) = lower($1)', [email]);
  return rows[0]?.id;
}

export async function countActiveManagers(db) {
  const { rows } = await db.query(
    "SELECT count(*)::int AS n FROM staff_users WHERE role = 'manager' AND is_active",
  );
  return rows[0].n;
}

export async function insertStaff(client, { firebase_uid, email, display_name, role }) {
  const { rows } = await client.query(
    `INSERT INTO staff_users (firebase_uid, email, display_name, role) VALUES ($1, $2, $3, $4) RETURNING id`,
    [firebase_uid, email, display_name, role],
  );
  return rows[0].id;
}

export async function updateStaff(client, id, { display_name, role, is_active }) {
  await client.query(
    `UPDATE staff_users
        SET display_name = $2, role = $3, is_active = $4,
            deactivated_at = CASE WHEN $4 THEN NULL ELSE COALESCE(deactivated_at, now()) END
      WHERE id = $1`,
    [id, display_name, role, is_active],
  );
}

// Returns the new password version, for issuing a fresh token.
export async function setPasswordHash(client, staffUserId, passwordHash) {
  const { rows } = await client.query(
    `INSERT INTO staff_credentials AS c (staff_user_id, password_hash, password_changed_at)
     VALUES ($1, $2, clock_timestamp())
     ON CONFLICT (staff_user_id)
     DO UPDATE SET password_hash = EXCLUDED.password_hash, password_changed_at = clock_timestamp()
     RETURNING ${PASSWORD_VERSION_SQL} AS pwv`,
    [staffUserId, passwordHash],
  );
  return rows[0].pwv;
}

// ----- Events calendar -----
// Booked events between two dates. Employees get no contact email or phone.
export async function listCalendarEvents(db, { from, to, includePending }) {
  const { rows } = await db.query(
    `SELECT r.id, to_char(r.event_date, 'YYYY-MM-DD') AS event_date, to_char(r.start_time, 'HH24:MI') AS start_time,
            r.party_size, r.event_type, r.contact_name, r.notes, r.status
       FROM booking_requests r
      WHERE r.event_date BETWEEN $1::date AND $2::date
        AND (r.status = 'confirmed' OR ($3 AND r.status = 'new'))
      ORDER BY r.event_date, r.start_time, r.id`,
    [from, to, includePending],
  );
  return rows;
}

// ----- Staff suggestions -----
const SUGGESTION_COLUMNS = `g.id, g.kind, g.body, g.submitted_name, g.status, g.created_at,
  u.display_name AS submitted_by, h.display_name AS handled_by_name`;

export async function insertSuggestion(db, { kind, body, submitted_name: name }, staffUserId) {
  const { rows } = await db.query(
    `INSERT INTO staff_suggestions (kind, body, submitted_name, staff_user_id) VALUES ($1, $2, $3, $4) RETURNING id`,
    [kind, body, name || null, staffUserId],
  );
  return rows[0].id;
}

// Managers see every suggestion; anyone else sees the ones their login sent.
export async function listSuggestions(db, { status, onlyStaffUserId }) {
  const { rows } = await db.query(
    `SELECT ${SUGGESTION_COLUMNS}
       FROM staff_suggestions g
       JOIN staff_users u ON u.id = g.staff_user_id
       LEFT JOIN staff_users h ON h.id = g.handled_by
      WHERE ($1::text IS NULL OR g.status = $1) AND ($2::bigint IS NULL OR g.staff_user_id = $2)
      ORDER BY (g.status = 'new') DESC, g.created_at DESC
      LIMIT 300`,
    [status ?? null, onlyStaffUserId ?? null],
  );
  return rows;
}

export async function setSuggestionStatus(db, id, status, staffUserId) {
  const { rowCount } = await db.query(
    'UPDATE staff_suggestions SET status = $2, handled_by = $3, updated_at = now() WHERE id = $1',
    [id, status, staffUserId],
  );
  return rowCount > 0;
}

export async function deleteBooking(db, id) {
  await db.query('DELETE FROM booking_requests WHERE id = $1', [id]);
}

export async function deleteSuggestion(db, id) {
  const { rowCount } = await db.query('DELETE FROM staff_suggestions WHERE id = $1', [id]);
  return rowCount > 0;
}

// ----- Staff Pick of the Day -----
// Today's picks, with what the menu needs to show each drink. Picks of drinks
// that have rotated off are left out.
export async function listStaffPicks(db, day) {
  const { rows } = await db.query(
    `SELECT p.id, p.staff_name, p.note, p.created_at, p.staff_user_id,
            b.id AS beer_id, b.name AS beer_name, b.abv, b.serving_type, b.tap_number,
            br.name AS brewery_name, br.country_code, s.name AS style_name
       FROM staff_picks p
       JOIN beers b ON b.id = p.beer_id AND b.status = 'available'
       JOIN breweries br ON br.id = b.brewery_id
       LEFT JOIN styles s ON s.id = b.style_id
      WHERE p.pick_date = $1::date
      ORDER BY p.created_at DESC
      LIMIT 30`,
    [day],
  );
  return rows;
}

export async function insertStaffPick(db, { beer_id: beerId, staff_name: name, note }, day, staffUserId) {
  const { rows } = await db.query(
    `INSERT INTO staff_picks (beer_id, staff_name, note, pick_date, staff_user_id)
     SELECT id, $2, $3, $4::date, $5 FROM beers WHERE id = $1 AND status = 'available'
     RETURNING id`,
    [beerId, name, note || null, day, staffUserId],
  );
  return rows[0]?.id ?? null;
}

// The manager can remove any pick; anyone else only picks their login made.
export async function deleteStaffPick(db, id, onlyStaffUserId) {
  const { rowCount } = await db.query(
    'DELETE FROM staff_picks WHERE id = $1 AND ($2::bigint IS NULL OR staff_user_id = $2)',
    [id, onlyStaffUserId ?? null],
  );
  return rowCount > 0;
}
