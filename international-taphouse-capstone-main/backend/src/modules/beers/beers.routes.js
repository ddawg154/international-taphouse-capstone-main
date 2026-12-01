import { Router } from 'express';
import { validateQuery } from '../../middleware/validate.js';
import { listBeers } from './beers.queries.js';
import { listBeersQuery } from './beers.schemas.js';

export function beersRoutes({ pool }) {
  const router = Router();

  // GET /api/v1/beers — the public menu (spec §4.1).
  router.get('/', validateQuery(listBeersQuery), async (req, res) => {
    const filters = req.valid.query;
    const { beers, total } = await listBeers(pool, filters);
    res.json({ beers, total, limit: filters.limit, offset: filters.offset });
  });

  return router;
}
