import { Router } from 'express';
import { authenticate, loadStaffUser } from '../../middleware/auth.js';
import { beersAdminRoutes } from '../beers/beers.admin.routes.js';
import { lookupRoutes } from '../lookups/lookups.routes.js';
import { tapsRoutes } from '../taps/taps.routes.js';

// Everything mounted on this router is behind authentication. Staff modules
// are mounted here, so a new route cannot be left unprotected by accident.
export function adminRoutes({ pool, verifyToken }) {
  const router = Router();

  router.use(authenticate(verifyToken), loadStaffUser(pool));

  // GET /api/v1/admin/me — the caller's own staff record.
  router.get('/me', (req, res) => {
    const { id, email, display_name, role } = req.staffUser;
    res.json({ id, email, display_name, role });
  });

  router.use('/beers', beersAdminRoutes({ pool }));
  router.use('/taps', tapsRoutes({ pool }));
  router.use('/breweries', lookupRoutes({ pool, key: 'breweries' }));
  router.use('/styles', lookupRoutes({ pool, key: 'styles' }));
  router.use('/ingredients', lookupRoutes({ pool, key: 'ingredients' }));

  return router;
}
