import request from 'supertest';
import { createTestApp } from './helpers/app.js';
import { auditRows, createBeer, createBrewery, createTestPool, resetDb } from './helpers/db.js';
import { signInStaff } from './helpers/staff.js';

const pool = createTestPool();
const app = createTestApp(pool);
const TAPS = '/api/v1/admin/taps';

let staff;
let brewery;

beforeEach(async () => {
  await resetDb(pool);
  staff = await signInStaff(app, pool);
  brewery = await createBrewery(pool);
});

afterAll(() => pool.end());

const draft = (name, extra = {}) => createBeer(pool, { name, brewery_id: brewery.id, ...extra });
const stateOf = async (id) =>
  (await pool.query('SELECT status, tap_number, archived_at FROM beers WHERE id = $1', [id])).rows[0];

describe('PUT /admin/taps/:tap_number', () => {
  test('puts a beer on an empty tap', async () => {
    const beer = await draft('Fresh Keg');
    const res = await staff.put(`${TAPS}/12`, { beer_id: beer.id });

    expect(res.status).toBe(200);
    expect(res.body.outgoing).toBeNull();
    expect(res.body.incoming).toMatchObject({ id: beer.id, tap_number: 12, status: 'available' });

    expect(await auditRows(pool)).toEqual([
      {
        staff_user_id: staff.user.id,
        action: 'tap.assign',
        entity_type: 'beer',
        entity_id: beer.id,
        changes: { tap_number: { before: null, after: 12 } },
      },
    ]);
  });

  test('a keg change archives the outgoing beer in the same call', async () => {
    const old = await draft('Old Keg', { tap_number: 12 });
    const fresh = await draft('Fresh Keg');

    const res = await staff.put(`${TAPS}/12`, { beer_id: fresh.id });
    expect(res.body.incoming).toMatchObject({ id: fresh.id, tap_number: 12 });
    expect(res.body.outgoing).toMatchObject({ id: old.id, tap_number: null, status: 'archived' });

    expect((await stateOf(old.id)).archived_at).not.toBeNull();
    expect((await auditRows(pool)).map((row) => [row.action, row.entity_id])).toEqual([
      ['tap.remove', old.id],
      ['tap.assign', fresh.id],
    ]);

    const menu = await request(app).get('/api/v1/beers');
    expect(menu.body.beers.map((beer) => beer.name)).toEqual(['Fresh Keg']);
  });

  test('putting an archived beer back on tap makes it available again', async () => {
    const returning = await draft('Seasonal', { status: 'archived' });
    const res = await staff.put(`${TAPS}/3`, { beer_id: returning.id });

    expect(res.body.incoming).toMatchObject({ status: 'available', tap_number: 3 });
    expect((await stateOf(returning.id)).archived_at).toBeNull();
    expect((await auditRows(pool))[0].changes).toEqual({
      tap_number: { before: null, after: 3 },
      status: { before: 'archived', after: 'available' },
    });
  });

  test('assigning a beer to the tap it is already on changes nothing', async () => {
    const beer = await draft('Steady', { tap_number: 5 });
    const res = await staff.put(`${TAPS}/5`, { beer_id: beer.id });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ incoming: { id: beer.id, tap_number: 5 }, outgoing: null });
    expect(await auditRows(pool)).toEqual([]);
  });

  test('refuses a beer that is already on another tap, and changes nothing', async () => {
    const beer = await draft('Elsewhere', { tap_number: 30 });
    const occupant = await draft('Occupant', { tap_number: 12 });

    const res = await staff.put(`${TAPS}/12`, { beer_id: beer.id });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toMatch(/tap 30/);

    expect(await stateOf(beer.id)).toMatchObject({ tap_number: 30, status: 'available' });
    expect(await stateOf(occupant.id)).toMatchObject({ tap_number: 12, status: 'available' });
    expect(await auditRows(pool)).toEqual([]);
  });

  test('moving a beer between taps takes an empty then an assign', async () => {
    const beer = await draft('Mover', { tap_number: 30 });
    await staff.delete(`${TAPS}/30`);
    const res = await staff.put(`${TAPS}/12`, { beer_id: beer.id });
    expect(res.body.incoming).toMatchObject({ tap_number: 12, status: 'available' });
  });

  test('refuses a bottle', async () => {
    const bottle = await draft('Bottle', { serving_type: 'bottle' });
    const res = await staff.put(`${TAPS}/12`, { beer_id: bottle.id });
    expect(res.status).toBe(422);
    expect(res.body.error.fields).toHaveProperty('beer_id');
  });

  test('a failed assignment leaves the outgoing beer on the tap', async () => {
    const occupant = await draft('Occupant', { tap_number: 12 });
    expect((await staff.put(`${TAPS}/12`, { beer_id: 9999 })).status).toBe(404);
    expect(await stateOf(occupant.id)).toMatchObject({ tap_number: 12, status: 'available' });
  });

  test.each([0, 60, -1])('tap %i does not exist', async (tap) => {
    const beer = await draft('Any');
    expect((await staff.put(`${TAPS}/${tap}`, { beer_id: beer.id })).status).toBe(404);
  });

  test('rejects a malformed tap number or body', async () => {
    const beer = await draft('Any');
    expect((await staff.put(`${TAPS}/abc`, { beer_id: beer.id })).status).toBe(400);
    expect((await staff.put(`${TAPS}/12`, {})).status).toBe(400);
    expect((await staff.put(`${TAPS}/12`, { beer_id: beer.id, note: 'x' })).status).toBe(400);
  });

  test('two staff assigning the same empty tap at once: one wins, one gets a conflict', async () => {
    const a = await draft('A');
    const b = await draft('B');
    const other = await signInStaff(app, pool, { firebase_uid: 'uid-2', email: 'two@example.test' });

    const results = await Promise.all([
      staff.put(`${TAPS}/12`, { beer_id: a.id }),
      other.put(`${TAPS}/12`, { beer_id: b.id }),
    ]);
    const statuses = results.map((res) => res.status).sort();

    const onTap = await pool.query('SELECT id FROM beers WHERE tap_number = 12');
    expect(onTap.rowCount).toBe(1);
    // Either the second request waited and replaced the first (200, 200), or
    // it lost the race outright (200, 409). Never two beers on one tap.
    expect([[200, 200], [200, 409]]).toContainEqual(statuses);
  });

  test('requires staff authentication', async () => {
    expect((await request(app).put(`${TAPS}/12`).send({ beer_id: 1 })).status).toBe(401);
    expect((await request(app).delete(`${TAPS}/12`)).status).toBe(401);
  });
});

describe('DELETE /admin/taps/:tap_number', () => {
  test('empties the tap and archives the beer', async () => {
    const beer = await draft('Kicked', { tap_number: 8 });
    const res = await staff.delete(`${TAPS}/8`);

    expect(res.status).toBe(200);
    expect(res.body.outgoing).toMatchObject({ id: beer.id, status: 'archived', tap_number: null });
    expect((await auditRows(pool))[0]).toMatchObject({
      action: 'tap.remove',
      entity_id: beer.id,
      changes: {
        tap_number: { before: 8, after: null },
        status: { before: 'available', after: 'archived' },
      },
    });
  });

  test('emptying an already empty tap is not an error', async () => {
    const res = await staff.delete(`${TAPS}/8`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ outgoing: null });
    expect(await auditRows(pool)).toEqual([]);
  });

  test('tap 60 does not exist', async () => {
    expect((await staff.delete(`${TAPS}/60`)).status).toBe(404);
  });
});
