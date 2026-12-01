import request from 'supertest';
import { createTestApp } from './helpers/app.js';
import { createBeer, createBrewery, createStyle, createTestPool, resetDb } from './helpers/db.js';

const pool = createTestPool();
const app = createTestApp(pool);

let weihenstephan;
let boulevard;
let hefeweizen;

beforeEach(async () => {
  await resetDb(pool);
  weihenstephan = await createBrewery(pool, { name: 'Weihenstephan', country_code: 'DE' });
  boulevard = await createBrewery(pool, { name: 'Boulevard Brewing', country_code: 'US' });
  hefeweizen = await createStyle(pool, { name: 'Hefeweizen' });
});

afterAll(() => pool.end());

const list = (query = {}) => request(app).get('/api/v1/beers').query(query);
const names = (res) => res.body.beers.map((beer) => beer.name);

describe('GET /api/v1/beers', () => {
  test('returns an empty list when there are no beers', async () => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ beers: [], total: 0, limit: 100, offset: 0 });
  });

  test('returns the menu-row fields with numeric ids and abv', async () => {
    const beer = await createBeer(pool, {
      name: 'Hefeweissbier',
      brewery_id: weihenstephan.id,
      style_id: hefeweizen.id,
      abv: 5.4,
      tap_number: 14,
    });

    const res = await list();
    expect(res.body.beers).toEqual([
      {
        id: beer.id,
        name: 'Hefeweissbier',
        brewery_name: 'Weihenstephan',
        style_name: 'Hefeweizen',
        country_code: 'DE',
        abv: 5.4,
        serving_type: 'draft',
        tap_number: 14,
      },
    ]);
    expect(typeof res.body.beers[0].id).toBe('number');
  });

  test('lists draft beers by tap number first, then bottles by name', async () => {
    await createBeer(pool, { name: 'Zebra Bottle', brewery_id: boulevard.id, serving_type: 'bottle' });
    await createBeer(pool, { name: 'Apple Bottle', brewery_id: boulevard.id, serving_type: 'bottle' });
    await createBeer(pool, { name: 'Tap Nine', brewery_id: boulevard.id, tap_number: 9 });
    await createBeer(pool, { name: 'Tap Two', brewery_id: boulevard.id, tap_number: 2 });

    expect(names(await list())).toEqual(['Tap Two', 'Tap Nine', 'Apple Bottle', 'Zebra Bottle']);
  });

  test('hides archived beers by default and shows them on request', async () => {
    await createBeer(pool, { name: 'Current', brewery_id: boulevard.id });
    await createBeer(pool, { name: 'Retired', brewery_id: boulevard.id, status: 'archived' });

    expect(names(await list())).toEqual(['Current']);
    expect(names(await list({ status: 'archived' }))).toEqual(['Retired']);
  });

  test('filters by serving type, style, brewery, and the brewery country', async () => {
    await createBeer(pool, { name: 'German Draft', brewery_id: weihenstephan.id, style_id: hefeweizen.id });
    await createBeer(pool, { name: 'US Bottle', brewery_id: boulevard.id, serving_type: 'bottle' });

    expect(names(await list({ serving_type: 'bottle' }))).toEqual(['US Bottle']);
    expect(names(await list({ style_id: hefeweizen.id }))).toEqual(['German Draft']);
    expect(names(await list({ brewery_id: boulevard.id }))).toEqual(['US Bottle']);
    expect(names(await list({ country_code: 'de' }))).toEqual(['German Draft']);
    expect(names(await list({ country_code: 'DE', serving_type: 'bottle' }))).toEqual([]);
  });

  test('searches beer and brewery names, including partial and misspelled text', async () => {
    await createBeer(pool, { name: 'Hefeweissbier', brewery_id: weihenstephan.id });
    await createBeer(pool, { name: 'Tank 7', brewery_id: boulevard.id });

    expect(names(await list({ q: 'hefe' }))).toEqual(['Hefeweissbier']);
    expect(names(await list({ q: 'boulevard' }))).toEqual(['Tank 7']);
    expect(names(await list({ q: 'hefeweisbier' }))).toEqual(['Hefeweissbier']);
    expect(names(await list({ q: 'stout' }))).toEqual([]);
  });

  test('treats LIKE wildcards in the search text literally', async () => {
    await createBeer(pool, { name: 'Tank 7', brewery_id: boulevard.id });
    expect(names(await list({ q: '%' }))).toEqual([]);
  });

  test('pages with limit and offset and reports the full total', async () => {
    for (const name of ['A', 'B', 'C']) {
      await createBeer(pool, { name, brewery_id: boulevard.id, serving_type: 'bottle' });
    }

    const res = await list({ limit: 2, offset: 1 });
    expect(names(res)).toEqual(['B', 'C']);
    expect(res.body).toMatchObject({ total: 3, limit: 2, offset: 1 });
  });

  test.each([
    [{ status: 'deleted' }, 'status'],
    [{ limit: 0 }, 'limit'],
    [{ limit: 500 }, 'limit'],
    [{ style_id: 'abc' }, 'style_id'],
    [{ country_code: 'Germany' }, 'country_code'],
    [{ sort: 'name' }, 'sort'],
  ])('rejects %j with 400 and names the field', async (query, field) => {
    const res = await list(query);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_failed');
    expect(res.body.error.fields).toHaveProperty(field);
  });

  test('is not open to SQL injection through the search text', async () => {
    await createBeer(pool, { name: 'Tank 7', brewery_id: boulevard.id });
    const res = await list({ q: "'; DROP TABLE beers; --" });
    expect(res.status).toBe(200);
    expect(names(await list())).toEqual(['Tank 7']);
  });
});
