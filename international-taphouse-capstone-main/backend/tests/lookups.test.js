import request from 'supertest';
import { createTestApp } from './helpers/app.js';
import { auditRows, createTestPool, resetDb } from './helpers/db.js';
import { signInStaff } from './helpers/staff.js';

const pool = createTestPool();
const app = createTestApp(pool);
const ADMIN = '/api/v1/admin';

let staff;

beforeEach(async () => {
  await resetDb(pool);
  staff = await signInStaff(app, pool);
});

afterAll(() => pool.end());

describe('breweries', () => {
  test('creates, lists by name, and edits', async () => {
    const created = await staff.post(`${ADMIN}/breweries`, { name: 'Weihenstephan', country_code: 'de' });
    expect(created.status).toBe(201);
    expect(created.body).toEqual({
      id: expect.any(Number),
      name: 'Weihenstephan',
      country_code: 'DE',
      city: null,
      website_url: null,
    });
    await staff.post(`${ADMIN}/breweries`, { name: 'Boulevard', country_code: 'US', city: 'Kansas City' });

    const list = await staff.get(`${ADMIN}/breweries`);
    expect(list.body.total).toBe(2);
    expect(list.body.breweries.map((b) => b.name)).toEqual(['Boulevard', 'Weihenstephan']);

    const edited = await staff.patch(`${ADMIN}/breweries/${created.body.id}`, { city: 'Freising' });
    expect(edited.body).toEqual({ ...created.body, city: 'Freising' });
  });

  test('audits create and update with the staff member', async () => {
    const { body } = await staff.post(`${ADMIN}/breweries`, { name: 'Boulevard', country_code: 'US' });
    await staff.patch(`${ADMIN}/breweries/${body.id}`, { country_code: 'CA' });

    const rows = await auditRows(pool);
    expect(rows.map((row) => [row.action, row.entity_type, row.entity_id, row.staff_user_id])).toEqual([
      ['brewery.create', 'brewery', body.id, staff.user.id],
      ['brewery.update', 'brewery', body.id, staff.user.id],
    ]);
    expect(rows[1].changes).toEqual({ country_code: { before: 'US', after: 'CA' } });
  });

  test('a duplicate name returns 409 with the existing id, on create and on rename', async () => {
    const { body: first } = await staff.post(`${ADMIN}/breweries`, { name: 'Boulevard', country_code: 'US' });
    const { body: second } = await staff.post(`${ADMIN}/breweries`, { name: 'Other', country_code: 'US' });

    const dup = await staff.post(`${ADMIN}/breweries`, { name: 'Boulevard', country_code: 'US' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.existing_id).toBe(first.id);

    const rename = await staff.patch(`${ADMIN}/breweries/${second.id}`, { name: 'Boulevard' });
    expect(rename.status).toBe(409);
    expect(rename.body.error.existing_id).toBe(first.id);
  });

  test.each([
    [{ name: 'X' }, 'country_code'],
    [{ name: 'X', country_code: 'USA' }, 'country_code'],
    [{ name: 'X', country_code: 'US', website_url: 'not a url' }, 'website_url'],
    [{ name: 'X', country_code: 'US', founded: 1040 }, 'founded'],
  ])('rejects %j with 400', async (body, field) => {
    const res = await staff.post(`${ADMIN}/breweries`, body);
    expect(res.status).toBe(400);
    expect(res.body.error.fields).toHaveProperty(field);
  });

  test('editing an unknown brewery is 404; an empty edit is 400; an unchanged edit is not audited', async () => {
    expect((await staff.patch(`${ADMIN}/breweries/9999`, { city: 'X' })).status).toBe(404);

    const { body } = await staff.post(`${ADMIN}/breweries`, { name: 'Boulevard', country_code: 'US' });
    expect((await staff.patch(`${ADMIN}/breweries/${body.id}`, {})).status).toBe(400);
    expect((await staff.patch(`${ADMIN}/breweries/${body.id}`, { name: 'Boulevard' })).status).toBe(200);
    expect((await auditRows(pool)).length).toBe(1);
  });

  test('there is no delete', async () => {
    const { body } = await staff.post(`${ADMIN}/breweries`, { name: 'Boulevard', country_code: 'US' });
    expect((await staff.delete(`${ADMIN}/breweries/${body.id}`)).status).toBe(404);
  });
});

describe('styles', () => {
  test('creates, lists, and edits', async () => {
    const created = await staff.post(`${ADMIN}/styles`, { name: 'Hefeweizen' });
    expect(created.body).toEqual({ id: expect.any(Number), name: 'Hefeweizen', description: null });

    const edited = await staff.patch(`${ADMIN}/styles/${created.body.id}`, { description: 'Cloudy wheat beer.' });
    expect(edited.body.description).toBe('Cloudy wheat beer.');

    expect((await staff.get(`${ADMIN}/styles`)).body).toEqual({ styles: [edited.body], total: 1 });
    expect((await staff.post(`${ADMIN}/styles`, { name: 'Hefeweizen' })).status).toBe(409);
  });
});

describe('ingredients', () => {
  test('creates active by default and can be retired, not deleted', async () => {
    const created = await staff.post(`${ADMIN}/ingredients`, { name: 'Wheat malt', category: 'malt' });
    expect(created.body).toEqual({ id: expect.any(Number), name: 'Wheat malt', category: 'malt', is_active: true });
    await staff.post(`${ADMIN}/ingredients`, { name: 'Citrus hops', category: 'hop' });

    const retired = await staff.patch(`${ADMIN}/ingredients/${created.body.id}`, { is_active: false });
    expect(retired.body.is_active).toBe(false);

    expect((await staff.get(`${ADMIN}/ingredients`)).body.total).toBe(2);
    const active = await staff.get(`${ADMIN}/ingredients?is_active=true`);
    expect(active.body.ingredients.map((i) => i.name)).toEqual(['Citrus hops']);

    expect((await auditRows(pool)).at(-1)).toMatchObject({
      action: 'ingredient.update',
      changes: { is_active: { before: true, after: false } },
    });
  });

  test('rejects an unknown category', async () => {
    const res = await staff.post(`${ADMIN}/ingredients`, { name: 'Water', category: 'liquid' });
    expect(res.status).toBe(400);
    expect(res.body.error.fields).toHaveProperty('category');
  });
});

test('lookup routes require staff authentication', async () => {
  for (const list of ['breweries', 'styles', 'ingredients']) {
    expect((await request(app).get(`${ADMIN}/${list}`)).status).toBe(401);
    expect((await request(app).post(`${ADMIN}/${list}`).send({ name: 'X' })).status).toBe(401);
  }
});
