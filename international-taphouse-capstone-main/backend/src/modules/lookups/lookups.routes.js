import { Router } from 'express';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { listRows } from './lookups.queries.js';
import { idParams, LOOKUPS } from './lookups.schemas.js';
import { createRow, updateRow } from './lookups.service.js';

// Breweries, styles and ingredients (spec §4.2): list, add, edit. No delete;
// an ingredient is retired with { "is_active": false }. `key` is one of the
// LOOKUPS names and is also the plural used in the list response.
export function lookupRoutes({ pool, key }) {
  const lookup = LOOKUPS[key];
  const router = Router();

  router.get('/', validateQuery(lookup.listQuery), async (req, res) => {
    const rows = await listRows(pool, lookup, req.valid.query);
    res.json({ [key]: rows, total: rows.length });
  });

  router.post('/', validateBody(lookup.createBody), async (req, res) => {
    res.status(201).json(await createRow(pool, req.staffUser, lookup, req.valid.body));
  });

  router.patch('/:id', validateParams(idParams), validateBody(lookup.updateBody), async (req, res) => {
    res.json(await updateRow(pool, req.staffUser, lookup, req.valid.params.id, req.valid.body));
  });

  return router;
}
