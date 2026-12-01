import { Router } from 'express';

export function healthRoutes({ pool }) {
  const router = Router();

  // Also the endpoint used for the Sprint 1 cold-start measurement.
  router.get('/', async (req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  });

  return router;
}
