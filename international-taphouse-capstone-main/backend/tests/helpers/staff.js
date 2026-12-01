import request from 'supertest';
import { createStaffUser } from './db.js';

// Creates a staff_users row and returns a function that makes authenticated
// requests as that person: as.get(url), as.post(url, body), ...
export async function signInStaff(app, pool, overrides = {}) {
  const user = await createStaffUser(pool, overrides);
  const send = (method) => (url, body) => {
    const req = request(app)[method](url).set('authorization', `Bearer dev:${user.firebase_uid}`);
    return body === undefined ? req : req.send(body);
  };
  return {
    user,
    get: send('get'),
    post: send('post'),
    patch: send('patch'),
    put: send('put'),
    delete: send('delete'),
  };
}
