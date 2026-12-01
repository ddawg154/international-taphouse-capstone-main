// Loads iTap's full drink list (backend/data/itap-drinks.json, built from
// itap-drink-database.xlsx) into the database.
//
//   node scripts/import-drinks.js            first run only (see below)
//   node scripts/import-drinks.js --force    load it again, resetting those drinks to the sheet
//
// It runs once per database: once most of the drinks from the file are there,
// it does nothing, so staff changes made on the website are never overwritten.
// On that first run, the old DEMO beers (loaded by seed-demo.js, never edited
// by staff) are archived so the demo and the real menu don't mix.
//
// Taps: the 34 tap drinks go on taps 1-34 (in the sheet's order). A tap that
// already has a staff-chosen beer on it is left alone.

import fs from 'node:fs';
import { createPool } from '../src/db/pool.js';
import { loadSiteConfig } from '../src/site/site.config.js';

const force = process.argv.includes('--force');
const data = JSON.parse(fs.readFileSync(new URL('../data/itap-drinks.json', import.meta.url), 'utf8'));

const config = loadSiteConfig({ ...process.env, SITE_AUTH_MODE: 'local', NODE_ENV: 'development' });
const pool = createPool(config.databaseUrl);
const client = await pool.connect();

try {
  const already = await client.query(
    `SELECT count(*)::int AS n
       FROM beers b JOIN breweries br ON br.id = b.brewery_id
      WHERE (br.name, b.name, b.serving_type) IN (SELECT * FROM unnest($1::text[], $2::text[], $3::text[]))`,
    [data.beers.map((b) => b.brewery), data.beers.map((b) => b.name), data.beers.map((b) => b.serving_type)],
  );
  // A few demo beers share names with real ones, so "loaded" means most of the list is here.
  // Histories: fill in any drink from the file that has none yet. Runs on every
  // start, and never replaces a history staff wrote or edited on the website.
  const filled = await client.query(
    `UPDATE beers b SET history = v.history, updated_at = now()
       FROM breweries br,
            unnest($1::text[], $2::text[], $3::text[], $4::text[]) AS v(brewery, name, serving_type, history)
      WHERE br.id = b.brewery_id AND br.name = v.brewery AND b.name = v.name AND b.serving_type = v.serving_type
        AND v.history IS NOT NULL AND (b.history IS NULL OR btrim(b.history) = '')`,
    [
      data.beers.map((b) => b.brewery),
      data.beers.map((b) => b.name),
      data.beers.map((b) => b.serving_type),
      data.beers.map((b) => b.history ?? null),
    ],
  );
  if (filled.rowCount) console.log(`Added a history to ${filled.rowCount} drinks.`);

  if (already.rows[0].n > data.beers.length / 2 && !force) {
    console.log(`The iTap drink list is already loaded (${already.rows[0].n} drinks found). Nothing changed.`);
  } else {
    await client.query('BEGIN');

    // Demo beers: loaded by a script (updated_by is NULL) and never touched by staff.
    const demo = await client.query(
      `UPDATE beers SET status = 'archived', archived_at = now(), tap_number = NULL, updated_at = now()
        WHERE status = 'available' AND updated_by IS NULL
        RETURNING id`,
    );

    const styleId = {};
    for (const s of data.styles) {
      const r = await client.query(
        `INSERT INTO styles (name, description) VALUES ($1, $2)
         ON CONFLICT (name) DO UPDATE SET description = COALESCE(styles.description, EXCLUDED.description)
         RETURNING id`,
        [s.name, s.description],
      );
      styleId[s.name] = r.rows[0].id;
    }

    const breweryId = {};
    for (const b of data.breweries) {
      const r = await client.query(
        `INSERT INTO breweries (name, country_code, city) VALUES ($1, $2, $3)
         ON CONFLICT (name) DO UPDATE SET city = COALESCE(breweries.city, EXCLUDED.city)
         RETURNING id`,
        [b.name, b.country_code, b.city],
      );
      breweryId[b.name] = r.rows[0].id;
    }

    let added = 0;
    let tapped = 0;
    const busyTaps = [];
    for (const b of data.beers) {
      let tap = b.tap_number;
      if (tap !== null) {
        const taken = await client.query(
          `SELECT 1 FROM beers b JOIN breweries br ON br.id = b.brewery_id
            WHERE b.tap_number = $1 AND NOT (br.name = $2 AND b.name = $3 AND b.serving_type = 'draft')`,
          [tap, b.brewery, b.name],
        );
        if (taken.rowCount) {
          busyTaps.push(tap);
          tap = null;
        }
      }
      const r = await client.query(
        `INSERT INTO beers (name, brewery_id, style_id, abv, serving_type, tap_number, history, details_complete)
         VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE)
         ON CONFLICT ON CONSTRAINT beers_brewery_name_serving_key DO UPDATE
           SET style_id = EXCLUDED.style_id, abv = EXCLUDED.abv, tap_number = EXCLUDED.tap_number,
               status = 'available', archived_at = NULL, updated_at = now()
         RETURNING (xmax = 0) AS inserted`,
        [b.name, breweryId[b.brewery], styleId[b.style], b.abv, b.serving_type, tap, b.history ?? null],
      );
      if (r.rows[0].inserted) added += 1;
      if (tap !== null) tapped += 1;
    }

    await client.query('COMMIT');
    console.log(
      `iTap drink list loaded: ${data.beers.length} drinks (${added} new), ${tapped} on tap, ` +
        `${data.breweries.length} breweries, ${data.styles.length} styles.` +
        (demo.rowCount ? ` Archived ${demo.rowCount} demo beers.` : ''),
    );
    if (busyTaps.length) console.log(`Taps already in use, left as they were: ${busyTaps.join(', ')}.`);
  }
} catch (err) {
  await client.query('ROLLBACK').catch(() => {});
  console.error(err.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
