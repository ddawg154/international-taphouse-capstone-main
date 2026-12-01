import { Router } from 'express';
import { notFound } from '../../lib/errors.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { getBeerById, listBeers } from './beers.queries.js';
import { adminListBeersQuery, beerIdParams, createBeerBody, updateBeerBody } from './beers.schemas.js';
import { archiveBeer, createBeer, restoreBeer, updateBeer } from './beers.service.js';

// Staff beer management (spec §4.2). Mounted under /admin, so every route
// here is already authenticated and has req.staffUser.
export function beersAdminRoutes({ pool }) {
  const router = Router();

  router.get('/', validateQuery(adminListBeersQuery), async (req, res) => {
    const filters = req.valid.query;
    const { beers, total } = await listBeers(pool, filters, { admin: true });
    res.json({ beers, total, limit: filters.limit, offset: filters.offset });
  });

  router.post('/', validateBody(createBeerBody), async (req, res) => {
    res.status(201).json(await createBeer(pool, req.staffUser, req.valid.body));
  });

  router.get('/:id', validateParams(beerIdParams), async (req, res) => {
    const beer = await getBeerById(pool, req.valid.params.id);
    if (!beer) throw notFound('No such beer');
    res.json(beer);
  });

  router.patch('/:id', validateParams(beerIdParams), validateBody(updateBeerBody), async (req, res) => {
    res.json(await updateBeer(pool, req.staffUser, req.valid.params.id, req.valid.body));
  });

  router.post('/:id/archive', validateParams(beerIdParams), async (req, res) => {
    res.json(await archiveBeer(pool, req.staffUser, req.valid.params.id));
  });

  router.post('/:id/restore', validateParams(beerIdParams), async (req, res) => {
    res.json(await restoreBeer(pool, req.staffUser, req.valid.params.id));
  });

  return router;
}
