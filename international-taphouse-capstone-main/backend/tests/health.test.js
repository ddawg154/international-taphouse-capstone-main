import request from 'supertest';
import { createTestApp } from './helpers/app.js';
import { createTestPool } from './helpers/db.js';

const pool = createTestPool();
const app = createTestApp(pool);

afterAll(() => pool.end());

test('GET /api/v1/health reports ok when the database answers', async () => {
  const res = await request(app).get('/api/v1/health');
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ status: 'ok' });
});

test('an unknown route returns 404 in the standard error shape', async () => {
  const res = await request(app).get('/api/v1/nope');
  expect(res.status).toBe(404);
  expect(res.body.error.code).toBe('not_found');
  expect(typeof res.body.error.message).toBe('string');
});

test('a body that is not valid JSON returns 400 malformed_json', async () => {
  const res = await request(app)
    .post('/api/v1/health')
    .set('content-type', 'application/json')
    .send('{not json');
  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe('malformed_json');
});
