import request from 'supertest';
import { createTestApp } from './helpers/app.js';
import {
  auditRows,
  createBeer,
  createBrewery,
  createIngredient,
  createStyle,
  createTestPool,
  resetDb,
} from './helpers/db.js';
import { signInStaff } from './helpers/staff.js';

const pool = createTestPool();
const app = createTestApp(pool);
const BEERS = '/api/v1/admin/beers';

let staff;
let brewery;
let style;
let wheat;
let hops;

beforeEach(async () => {
  await resetDb(pool);
  staff = await signInStaff(app, pool);
  brewery = await createBrewery(pool, { name: 'Weihenstephan', country_code: 'DE' });
  style = await createStyle(pool, { name: 'Hefeweizen' });
  wheat = await createIngredient(pool, { name: 'Wheat malt', category: 'malt' });
  hops = await createIngredient(pool, { name: 'Hallertau hops', category: 'hop' });
});

afterAll(() => pool.end());

const minimal = () => ({ name: 'Hefeweissbier', brewery_id: brewery.id, abv: 5.4, serving_type: 'draft' });
const full = () => ({
  ...minimal(),
  style_id: style.id,
  ingredient_ids: [wheat.id, hops.id],
  history: 'Brewed at the oldest brewery in the world.',
});

test('every staff beer route refuses a request with no token', async () => {
  expect((await request(app).get(BEERS)).status).toBe(401);
  expect((await request(app).post(BEERS).send(minimal())).status).toBe(401);
  expect((await request(app).patch(`${BEERS}/1`).send({ abv: 5 })).status).toBe(401);
});

describe('POST /admin/beers', () => {
  test('creates a beer and returns the full beer object', async () => {
    const res = await staff.post(BEERS, full());
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(Number),
      name: 'Hefeweissbier',
      brewery: { id: brewery.id, name: 'Weihenstephan', country_code: 'DE' },
      style: { id: style.id, name: 'Hefeweizen' },
      abv: 5.4,
      serving_type: 'draft',
      status: 'available',
      tap_number: null,
      ingredients: [
        { id: hops.id, name: 'Hallertau hops', category: 'hop' },
        { id: wheat.id, name: 'Wheat malt', category: 'malt' },
      ],
      history: 'Brewed at the oldest brewery in the world.',
      details_complete: true,
    });
  });

  test('a beer missing style, ingredients or history is not details_complete', async () => {
    expect((await staff.post(BEERS, minimal())).body.details_complete).toBe(false);

    const { style_id, ...noStyle } = full();
    expect((await staff.post(BEERS, { ...noStyle, name: 'B' })).body.details_complete).toBe(false);
    expect((await staff.post(BEERS, { ...full(), name: 'C', ingredient_ids: [] })).body.details_complete).toBe(false);
    expect((await staff.post(BEERS, { ...full(), name: 'D', history: '   ' })).body.details_complete).toBe(false);
  });

  test('the new beer appears on the public menu', async () => {
    await staff.post(BEERS, minimal());
    const menu = await request(app).get('/api/v1/beers');
    expect(menu.body.beers.map((beer) => beer.name)).toEqual(['Hefeweissbier']);
  });

  test('records who created it in the audit log', async () => {
    const res = await staff.post(BEERS, full());
    const [row, ...rest] = await auditRows(pool);
    expect(rest).toEqual([]);
    expect(row).toMatchObject({
      staff_user_id: staff.user.id,
      action: 'beer.create',
      entity_type: 'beer',
      entity_id: res.body.id,
    });
    expect(row.changes.name).toEqual({ before: null, after: 'Hefeweissbier' });
    expect(row.changes.ingredient_ids.after).toEqual([wheat.id, hops.id].sort((a, b) => a - b));
  });

  test('a duplicate returns 409 with the existing beer id, and the same beer in a bottle is allowed', async () => {
    const first = await staff.post(BEERS, minimal());
    const dup = await staff.post(BEERS, minimal());
    expect(dup.status).toBe(409);
    expect(dup.body.error).toMatchObject({ code: 'conflict', existing_id: first.body.id });

    expect((await staff.post(BEERS, { ...minimal(), serving_type: 'bottle' })).status).toBe(201);
  });

  test('rejects references to rows that do not exist, and retired ingredients', async () => {
    const noBrewery = await staff.post(BEERS, { ...minimal(), brewery_id: 9999 });
    expect(noBrewery.status).toBe(422);
    expect(noBrewery.body.error.fields).toHaveProperty('brewery_id');

    expect((await staff.post(BEERS, { ...minimal(), style_id: 9999 })).body.error.fields).toHaveProperty('style_id');
    expect((await staff.post(BEERS, { ...minimal(), ingredient_ids: [9999] })).status).toBe(422);

    const retired = await createIngredient(pool, { name: 'Old hop', is_active: false });
    expect((await staff.post(BEERS, { ...minimal(), ingredient_ids: [retired.id] })).status).toBe(422);

    expect(await auditRows(pool)).toEqual([]);
  });

  test.each([
    [{ status: 'archived' }, 'status'],
    [{ tap_number: 3 }, 'tap_number'],
    [{ abv: 80 }, 'abv'],
    [{ abv: '5.4' }, 'abv'],
    [{ name: '  ' }, 'name'],
    [{ serving_type: 'can' }, 'serving_type'],
    [{ ingredient_ids: [1, 1] }, 'ingredient_ids'],
  ])('rejects %j with 400', async (extra, field) => {
    const res = await staff.post(BEERS, { ...minimal(), ...extra });
    expect(res.status).toBe(400);
    expect(res.body.error.fields).toHaveProperty(field);
  });

  test('rejects a body with required fields missing', async () => {
    const res = await staff.post(BEERS, { name: 'Only a name' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['abv', 'brewery_id', 'serving_type']);
  });
});

describe('GET /admin/beers', () => {
  test('lists with status and details_complete, and filters the needs-details queue', async () => {
    await staff.post(BEERS, full());
    await staff.post(BEERS, { ...minimal(), name: 'Unfinished' });

    const all = await staff.get(BEERS);
    expect(all.body.total).toBe(2);
    expect(all.body.beers[0]).toMatchObject({ status: 'available', details_complete: expect.any(Boolean) });

    const queue = await staff.get(`${BEERS}?details_complete=false`);
    expect(queue.body.beers.map((beer) => beer.name)).toEqual(['Unfinished']);
  });

  test('GET /admin/beers/:id returns one beer, or 404', async () => {
    const created = await staff.post(BEERS, full());
    expect((await staff.get(`${BEERS}/${created.body.id}`)).body).toEqual(created.body);
    expect((await staff.get(`${BEERS}/9999`)).status).toBe(404);
    expect((await staff.get(`${BEERS}/abc`)).status).toBe(400);
  });
});

describe('PATCH /admin/beers/:id', () => {
  test('changes only the fields sent and audits before and after', async () => {
    const { body: beer } = await staff.post(BEERS, full());
    const res = await staff.patch(`${BEERS}/${beer.id}`, { abv: 5.6, name: 'Hefe Weissbier' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...beer, abv: 5.6, name: 'Hefe Weissbier' });

    const update = (await auditRows(pool)).at(-1);
    expect(update.action).toBe('beer.update');
    expect(update.changes).toEqual({
      abv: { before: 5.4, after: 5.6 },
      name: { before: 'Hefeweissbier', after: 'Hefe Weissbier' },
    });
  });

  test('filling in the missing details makes the beer complete, and clearing one undoes it', async () => {
    const { body: beer } = await staff.post(BEERS, minimal());
    const filled = await staff.patch(`${BEERS}/${beer.id}`, {
      style_id: style.id,
      ingredient_ids: [wheat.id],
      history: 'A history.',
    });
    expect(filled.body.details_complete).toBe(true);
    expect(filled.body.ingredients.map((i) => i.name)).toEqual(['Wheat malt']);

    const cleared = await staff.patch(`${BEERS}/${beer.id}`, { style_id: null });
    expect(cleared.body.style).toBeNull();
    expect(cleared.body.details_complete).toBe(false);
  });

  test('ingredient_ids replaces the whole set', async () => {
    const { body: beer } = await staff.post(BEERS, full());
    const res = await staff.patch(`${BEERS}/${beer.id}`, { ingredient_ids: [hops.id] });
    expect(res.body.ingredients.map((i) => i.id)).toEqual([hops.id]);
  });

  test('a request that changes nothing writes no audit row', async () => {
    const { body: beer } = await staff.post(BEERS, full());
    const res = await staff.patch(`${BEERS}/${beer.id}`, { abv: 5.4 });
    expect(res.status).toBe(200);
    expect((await auditRows(pool)).map((row) => row.action)).toEqual(['beer.create']);
  });

  test('a retired ingredient already on the beer may stay but cannot be added', async () => {
    const { body: beer } = await staff.post(BEERS, full());
    await pool.query('UPDATE ingredients SET is_active = FALSE WHERE id = $1', [wheat.id]);

    expect((await staff.patch(`${BEERS}/${beer.id}`, { ingredient_ids: [wheat.id] })).status).toBe(200);

    const { body: other } = await staff.post(BEERS, { ...minimal(), name: 'Other' });
    expect((await staff.patch(`${BEERS}/${other.id}`, { ingredient_ids: [wheat.id] })).status).toBe(422);
  });

  test('serving type can change, but not while the beer is on a tap', async () => {
    const tapped = await createBeer(pool, { name: 'On Tap', brewery_id: brewery.id, tap_number: 7 });
    const blocked = await staff.patch(`${BEERS}/${tapped.id}`, { serving_type: 'bottle' });
    expect(blocked.status).toBe(422);
    expect(blocked.body.error.fields).toHaveProperty('serving_type');

    const { body: loose } = await staff.post(BEERS, minimal());
    const changed = await staff.patch(`${BEERS}/${loose.id}`, { serving_type: 'bottle' });
    expect(changed.body.serving_type).toBe('bottle');
  });

  test('renaming onto an existing beer returns 409 with its id', async () => {
    const { body: first } = await staff.post(BEERS, minimal());
    const { body: second } = await staff.post(BEERS, { ...minimal(), name: 'Second' });
    const res = await staff.patch(`${BEERS}/${second.id}`, { name: 'Hefeweissbier' });
    expect(res.status).toBe(409);
    expect(res.body.error.existing_id).toBe(first.id);
  });

  test('rejects status, tap_number, an empty body, and an unknown beer', async () => {
    const { body: beer } = await staff.post(BEERS, minimal());
    expect((await staff.patch(`${BEERS}/${beer.id}`, { status: 'archived' })).status).toBe(400);
    expect((await staff.patch(`${BEERS}/${beer.id}`, { tap_number: 4 })).status).toBe(400);
    expect((await staff.patch(`${BEERS}/${beer.id}`, {})).status).toBe(400);
    expect((await staff.patch(`${BEERS}/9999`, { abv: 5 })).status).toBe(404);
  });

  test('last write wins and both edits are audited', async () => {
    const { body: beer } = await staff.post(BEERS, minimal());
    const other = await signInStaff(app, pool, { firebase_uid: 'uid-2', email: 'two@example.test' });

    await Promise.all([
      staff.patch(`${BEERS}/${beer.id}`, { abv: 6 }),
      other.patch(`${BEERS}/${beer.id}`, { abv: 7 }),
    ]);

    const updates = (await auditRows(pool)).filter((row) => row.action === 'beer.update');
    expect(updates.map((row) => row.staff_user_id).sort()).toEqual([staff.user.id, other.user.id].sort());
    const final = (await staff.get(`${BEERS}/${beer.id}`)).body.abv;
    expect(final).toBe(updates.at(-1).changes.abv.after);
  });
});

describe('archive and restore', () => {
  test('archives a bottle, hides it from the menu, and restores it', async () => {
    const { body: beer } = await staff.post(BEERS, { ...minimal(), serving_type: 'bottle' });

    const archived = await staff.post(`${BEERS}/${beer.id}/archive`);
    expect(archived.status).toBe(200);
    expect(archived.body.status).toBe('archived');
    expect((await request(app).get('/api/v1/beers')).body.total).toBe(0);
    expect((await request(app).get('/api/v1/beers?status=archived')).body.total).toBe(1);

    const restored = await staff.post(`${BEERS}/${beer.id}/restore`);
    expect(restored.body.status).toBe('available');

    expect((await auditRows(pool)).map((row) => row.action)).toEqual([
      'beer.create',
      'beer.archive',
      'beer.restore',
    ]);
  });

  test('refuses to archive a beer that is on a tap', async () => {
    const tapped = await createBeer(pool, { name: 'On Tap', brewery_id: brewery.id, tap_number: 7 });
    const res = await staff.post(`${BEERS}/${tapped.id}/archive`);
    expect(res.status).toBe(422);
    expect(res.body.error.message).toMatch(/tap 7/);
    expect(await auditRows(pool)).toEqual([]);
  });

  test('refuses to archive twice, restore an available beer, or act on an unknown beer', async () => {
    const { body: beer } = await staff.post(BEERS, minimal());
    expect((await staff.post(`${BEERS}/${beer.id}/restore`)).status).toBe(422);
    await staff.post(`${BEERS}/${beer.id}/archive`);
    expect((await staff.post(`${BEERS}/${beer.id}/archive`)).status).toBe(422);
    expect((await staff.post(`${BEERS}/9999/archive`)).status).toBe(404);
    expect((await staff.post(`${BEERS}/9999/restore`)).status).toBe(404);
  });
});
