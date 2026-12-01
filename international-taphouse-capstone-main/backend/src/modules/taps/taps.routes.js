import { Router } from 'express';
import { notFound } from '../../lib/errors.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { assignTapBody, TAP_COUNT, tapParams } from './taps.schemas.js';
import { assignTap, emptyTap } from './taps.service.js';

function requireRealTap(req, res, next) {
  const { tap_number: tapNumber } = req.valid.params;
  if (tapNumber < 1 || tapNumber > TAP_COUNT) return next(notFound(`No such tap: ${tapNumber}`));
  return next();
}

// Tap assignment (spec §4.2). Mounted under /admin.
export function tapsRoutes({ pool }) {
  const router = Router();
  const tap = [validateParams(tapParams), requireRealTap];

  router.put('/:tap_number', tap, validateBody(assignTapBody), async (req, res) => {
    res.json(await assignTap(pool, req.staffUser, req.valid.params.tap_number, req.valid.body.beer_id));
  });

  router.delete('/:tap_number', tap, async (req, res) => {
    res.json(await emptyTap(pool, req.staffUser, req.valid.params.tap_number));
  });

  return router;
}
