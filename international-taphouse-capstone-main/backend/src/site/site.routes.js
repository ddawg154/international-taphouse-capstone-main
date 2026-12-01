import { Router } from 'express';
import { withTransaction, isUniqueViolation } from '../db/tx.js';
import { recordAudit, diff } from '../lib/audit.js';
import { ApiError, conflict, forbidden, notFound, unauthorized, unprocessable } from '../lib/errors.js';
import { authenticate, loadStaffUser } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import { getBeerById } from '../modules/beers/beers.queries.js';
import { draftBoardRoutes } from './draftBoard.js';
import { hashPassword, issueToken, newLocalUid, verifyPassword } from './localAuth.js';
import { createBookingNotifier } from './bookingEmail.js';
import { blockMenuEditor, isMenuEditor } from './menuEditor.js';
import { rateLimit } from './rateLimit.js';
import * as q from './site.queries.js';
import * as s from './site.schemas.js';

// "YYYY-MM-DD" today in the bar's time zone.
export function localToday(timeZone, now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function addDays(isoDay, days) {
  const d = new Date(`${isoDay}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// A dummy hash so a login for an unknown email takes as long as a real one.
const DUMMY_HASH = await hashPassword('timing-equalizer-not-a-real-password');

// ---------------------------------------------------------------------------
// Public routes, mounted at /api/v1. No login.
// ---------------------------------------------------------------------------
export function sitePublicRoutes({ pool, config }) {
  const router = Router();
  const notifyBooking = config.bookingEmail ? createBookingNotifier(config) : null;

  // Which features the frontend should show, and where the trivia app runs.
  router.get('/site-info', (req, res) => {
    res.json({ trivia_url: config.triviaUrl, auth_mode: config.authMode, time_zone: config.timeZone });
  });

  // GET /staff-picks — today's Staff Picks for the Menu page.
  router.get('/staff-picks', async (req, res) => {
    const picks = await q.listStaffPicks(pool, localToday(config.timeZone));
    res.json({ picks: picks.map(({ staff_user_id: _hidden, ...p }) => p) });
  });

  // GET /beers/:id — one drink's full detail card (spec §4.1).
  router.get('/beers/:id', validateParams(s.beerIdParams), async (req, res) => {
    const beer = await getBeerById(pool, req.valid.params.id);
    if (!beer) throw notFound('No such beer');
    res.json(beer);
  });

  // GET /menu/filters — styles and countries for the menu's filter controls.
  router.get('/menu/filters', validateQuery(s.menuFiltersQuery), async (req, res) => {
    res.json(await q.menuFilters(pool, req.valid.query));
  });

  // POST /view-events — sent by the browser after a drink card has been open
  // for 3 seconds. Repeats within a visit are ignored. Always 204 for a real beer.
  router.post(
    '/view-events',
    rateLimit({ windowMs: 10 * 60 * 1000, max: 300 }),
    validateBody(s.viewEventBody),
    async (req, res) => {
      const ok = await q.insertViewEvent(pool, req.valid.body);
      if (!ok) throw notFound('No such beer');
      res.status(204).end();
    },
  );

  // POST /booking-requests — the public event request form.
  router.post(
    '/booking-requests',
    rateLimit({ windowMs: 60 * 60 * 1000, max: 5, message: 'Too many booking requests from this device. Please call or email the bar instead.' }),
    validateBody(s.bookingBody),
    async (req, res) => {
      const body = req.valid.body;
      // Honeypot: real people never fill in the hidden "website" field.
      if (body.website) return res.status(201).json({ ok: true });

      const today = localToday(config.timeZone);
      if (body.event_date < today) throw unprocessable('event_date is in the past', { event_date: 'must be today or later' });
      if (body.event_date > addDays(today, 366)) {
        throw unprocessable('event_date is too far ahead', { event_date: 'must be within the next year' });
      }

      const id = await q.insertBooking(pool, body);
      // Email staff (bookingEmail.js). The request is already saved, so a
      // failed email is only logged and never shown to the customer.
      if (notifyBooking) {
        notifyBooking(body, id).catch((err) => console.error(`Booking #${id} email failed: ${err.message}`));
      }
      res.status(201).json({ ok: true, id });
    },
  );

  // POST /auth/login — email + password sign-in for SITE_AUTH_MODE=local.
  // `portal` is the sign-in screen used: the manager and employees each have
  // their own screen, and an account can only sign in on its own one.
  router.post(
    '/auth/login',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 10,
      key: (req) => `${req.ip}|${String(req.body?.email ?? '').toLowerCase()}`,
      message: 'Too many sign-in attempts. Wait 15 minutes and try again.',
    }),
    validateBody(s.loginBody),
    async (req, res) => {
      if (config.authMode !== 'local') throw notFound('Password sign-in is not enabled on this server');
      const { email, password, portal } = req.valid.body;

      const login = await q.findLogin(pool, email);
      const passwordOk = await verifyPassword(password, login?.password_hash ?? DUMMY_HASH);
      if (!login || !login.password_hash || !passwordOk) throw unauthorized('Wrong email or password');
      if (!login.is_active) throw forbidden('This account has been turned off. Ask the manager.');

      // The Menu Editor login only works on its own screen, and only it works there.
      if (portal === 'menu' && !isMenuEditor(login)) throw unauthorized('Wrong password');
      if (portal !== 'menu' && isMenuEditor(login)) {
        throw forbidden('This is the Menu Editor login. Use the Menu Editor sign-in.');
      }
      if (portal === 'manager' && login.role !== 'manager') {
        throw forbidden('This is an employee account. Use the Employee sign-in.');
      }
      if (portal !== 'manager' && login.role !== 'staff') {
        throw forbidden('This is a manager account. Use the Manager sign-in.');
      }

      const { token, expiresAt } = issueToken(config.sessionSecret, { uid: login.firebase_uid, pwv: login.pwv });
      res.json({
        token,
        expires_at: expiresAt,
        user: { id: login.id, email: login.email, display_name: login.display_name, role: login.role },
      });
    },
  );

  router.use(
    '/draft-board.jpg',
    draftBoardRoutes({
      sourceUrl: config.draftBoardUrl,
      timeZone: config.timeZone,
      refreshHour: config.draftBoardRefreshHour,
    }),
  );

  return router;
}

// ---------------------------------------------------------------------------
// Staff routes, mounted at /api/v1/admin. Each path below is put behind the
// same authenticate → loadStaffUser middleware the existing admin router
// uses. Other /admin paths fall through untouched to the existing router.
// ---------------------------------------------------------------------------

// Manager-only. With SITE_AUTH_MODE=firebase this also requires the second sign-in
// factor, like requireRole('manager'). Local mode has no second factor yet.
function requireManager(req, res, next) {
  if (req.staffUser.role !== 'manager') return next(forbidden('Manager role required'));
  if (req.auth.method !== 'local' && !req.auth.secondFactor) return next(forbidden('Second sign-in factor required'));
  return next();
}

export function siteAdminRoutes({ pool, verifyToken, config }) {
  const router = Router();
  const signedIn = [authenticate(verifyToken), loadStaffUser(pool)];
  router.use(
    ['/booking-requests', '/analytics', '/staff', '/me/password', '/events-calendar', '/suggestions', '/staff-picks'],
    ...signedIn,
    blockMenuEditor,
  );

  // ----- Booking requests (manager only; employees see confirmed events on the calendar) -----
  router.get('/booking-requests', requireManager, validateQuery(s.bookingListQuery), async (req, res) => {
    const filters = req.valid.query;
    const result = await q.listBookings(pool, { ...filters, today: localToday(config.timeZone) });
    res.json({ ...result, limit: filters.limit, offset: filters.offset });
  });

  router.patch(
    '/booking-requests/:id',
    requireManager,
    validateParams(s.idParams),
    validateBody(s.bookingPatchBody),
    async (req, res) => {
      const { id } = req.valid.params;
      const { status } = req.valid.body;
      await withTransaction(pool, async (client) => {
        const before = await q.lockBooking(client, id);
        if (!before) throw notFound('No such booking request');
        if (before.status === status) return;
        await q.setBookingStatus(client, id, status, req.staffUser.id);
        await recordAudit(client, {
          staffUserId: req.staffUser.id,
          action: 'booking.update',
          entityType: 'booking_request',
          entityId: id,
          changes: { status: { before: before.status, after: status } },
        });
      });
      res.json(await q.getBooking(pool, id));
    },
  );

  // Deleting a request removes it for good (the audit log keeps a note of it).
  router.delete('/booking-requests/:id', requireManager, validateParams(s.idParams), async (req, res) => {
    const { id } = req.valid.params;
    await withTransaction(pool, async (client) => {
      const before = await q.lockBooking(client, id);
      if (!before) throw notFound('No such booking request');
      await q.deleteBooking(client, id);
      await recordAudit(client, {
        staffUserId: req.staffUser.id,
        action: 'booking.delete',
        entityType: 'booking_request',
        entityId: id,
        changes: { status: { before: before.status, after: null } },
      });
    });
    res.status(204).end();
  });

  // ----- Events calendar (either role) -----
  // Confirmed events between two dates; the manager also sees requests still waiting.
  router.get('/events-calendar', validateQuery(s.calendarQuery), async (req, res) => {
    const { from, to } = req.valid.query;
    const days = (Date.parse(to) - Date.parse(from)) / 864e5;
    if (days > 62) throw unprocessable('Pick up to two months at a time', { to: 'at most 62 days after from' });
    const includePending = req.staffUser.role === 'manager';
    res.json({ events: await q.listCalendarEvents(pool, { from, to, includePending }) });
  });

  // ----- Suggestions: drink requests and ideas for the bar -----
  router.post('/suggestions', validateBody(s.suggestionBody), async (req, res) => {
    const id = await q.insertSuggestion(pool, req.valid.body, req.staffUser.id);
    res.status(201).json({ ok: true, id });
  });

  router.get('/suggestions', validateQuery(s.suggestionListQuery), async (req, res) => {
    const isManager = req.staffUser.role === 'manager';
    const suggestions = await q.listSuggestions(pool, {
      status: req.valid.query.status,
      onlyStaffUserId: isManager ? null : req.staffUser.id,
    });
    res.json({ suggestions });
  });

  router.patch('/suggestions/:id', requireManager, validateParams(s.idParams), validateBody(s.suggestionPatchBody), async (req, res) => {
    const ok = await q.setSuggestionStatus(pool, req.valid.params.id, req.valid.body.status, req.staffUser.id);
    if (!ok) throw notFound('No such suggestion');
    res.json({ ok: true });
  });

  router.delete('/suggestions/:id', requireManager, validateParams(s.idParams), async (req, res) => {
    if (!(await q.deleteSuggestion(pool, req.valid.params.id))) throw notFound('No such suggestion');
    res.status(204).end();
  });

  // ----- Staff Pick of the Day (either role) -----
  router.get('/staff-picks', async (req, res) => {
    const isManager = req.staffUser.role === 'manager';
    const picks = await q.listStaffPicks(pool, localToday(config.timeZone));
    res.json({ picks: picks.map((p) => ({ ...p, can_remove: isManager || String(p.staff_user_id) === String(req.staffUser.id) })) });
  });

  router.post('/staff-picks', validateBody(s.staffPickBody), async (req, res) => {
    const id = await q.insertStaffPick(pool, req.valid.body, localToday(config.timeZone), req.staffUser.id);
    if (!id) throw unprocessable('That drink is not on the menu right now', { beer_id: 'pick a drink that is on the menu' });
    res.status(201).json({ ok: true, id });
  });

  router.delete('/staff-picks/:id', validateParams(s.idParams), async (req, res) => {
    const onlyMine = req.staffUser.role === 'manager' ? null : req.staffUser.id;
    if (!(await q.deleteStaffPick(pool, req.valid.params.id, onlyMine))) throw notFound('No such pick');
    res.status(204).end();
  });

  // ----- Analytics (either role) -----
  router.get('/analytics/top-beers', validateQuery(s.topBeersQuery), async (req, res) => {
    const today = localToday(config.timeZone);
    const to = req.valid.query.to ?? today;
    const from = req.valid.query.from ?? addDays(to, -29);
    if (from > to) throw unprocessable('from must be on or before to', { from: 'must be on or before to' });
    const result = await q.topBeers(pool, { from, to, limit: req.valid.query.limit, timeZone: config.timeZone });
    res.json({ from, to, ...result });
  });

  // ----- Change your own password (local mode) -----
  router.post('/me/password', validateBody(s.passwordChangeBody), async (req, res) => {
    if (config.authMode !== 'local') throw notFound('Password sign-in is not enabled on this server');
    const { current_password, new_password } = req.valid.body;
    const hash = await q.getPasswordHash(pool, req.staffUser.id);
    if (!hash || !(await verifyPassword(current_password, hash))) {
      throw unprocessable('Current password is wrong', { current_password: 'is wrong' });
    }
    const newHash = await hashPassword(new_password);
    const pwv = await withTransaction(pool, async (client) => {
      const version = await q.setPasswordHash(client, req.staffUser.id, newHash);
      await recordAudit(client, {
        staffUserId: req.staffUser.id,
        action: 'staff.password_change',
        entityType: 'staff_user',
        entityId: req.staffUser.id,
        changes: {},
      });
      return version;
    });
    // Old sessions stop working once the password changes; hand back a new one.
    const { token, expiresAt } = issueToken(config.sessionSecret, { uid: req.staffUser.firebase_uid, pwv });
    res.json({ token, expires_at: expiresAt });
  });

  // ----- Staff accounts (manager only; spec §4.2) -----
  router.get('/staff', requireManager, async (req, res) => {
    const staff = await q.listStaff(pool);
    res.json({ staff, total: staff.length });
  });

  router.post('/staff', requireManager, validateBody(s.staffCreateBody), async (req, res) => {
    if (config.authMode !== 'local') {
      // With Firebase, accounts are created through the Firebase Admin SDK
      // (spec §5, "Account lifecycle"), which is the backend owner's piece.
      throw new ApiError(501, 'not_implemented', 'Adding accounts here only works with SITE_AUTH_MODE=local');
    }
    const body = req.valid.body;
    const existing = await q.findStaffIdByEmail(pool, body.email);
    if (existing) throw conflict('An account with that email already exists', { existing_id: existing });

    const hash = await hashPassword(body.password);
    let id;
    try {
      id = await withTransaction(pool, async (client) => {
        const newId = await q.insertStaff(client, {
          firebase_uid: newLocalUid(),
          email: body.email,
          display_name: body.display_name,
          role: body.role,
        });
        await q.setPasswordHash(client, newId, hash);
        await recordAudit(client, {
          staffUserId: req.staffUser.id,
          action: 'staff.create',
          entityType: 'staff_user',
          entityId: newId,
          changes: diff(null, { email: body.email, display_name: body.display_name, role: body.role }, ['email', 'display_name', 'role']),
        });
        return newId;
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict('An account with that email already exists');
      throw err;
    }
    res.status(201).json(await q.getStaff(pool, id));
  });

  router.patch('/staff/:id', requireManager, validateParams(s.idParams), validateBody(s.staffPatchBody), async (req, res) => {
    const { id } = req.valid.params;
    const body = req.valid.body;
    if (body.password !== undefined && config.authMode !== 'local') {
      throw new ApiError(501, 'not_implemented', 'Passwords are managed in Firebase when SITE_AUTH_MODE=firebase');
    }
    const self = id === req.staffUser.id;
    if (self && (body.is_active === false || body.role === 'staff')) {
      throw unprocessable('You cannot turn off or demote your own account', { [body.is_active === false ? 'is_active' : 'role']: 'not allowed on your own account' });
    }
    const newHash = body.password !== undefined ? await hashPassword(body.password) : null;

    await withTransaction(pool, async (client) => {
      const before = await q.lockStaff(client, id);
      if (!before) throw notFound('No such staff member');
      const after = {
        display_name: body.display_name ?? before.display_name,
        role: body.role ?? before.role,
        is_active: body.is_active ?? before.is_active,
      };
      const losingManager = before.role === 'manager' && before.is_active && (after.role !== 'manager' || !after.is_active);
      if (losingManager && (await q.countActiveManagers(client)) <= 1) {
        throw unprocessable('There must always be at least one active manager');
      }
      const changes = diff(before, after, ['display_name', 'role', 'is_active']);
      if (Object.keys(changes).length) await q.updateStaff(client, id, after);
      if (newHash) {
        await q.setPasswordHash(client, id, newHash);
        changes.password = { before: null, after: 'reset' };
      }
      if (Object.keys(changes).length) {
        await recordAudit(client, {
          staffUserId: req.staffUser.id,
          action: 'staff.update',
          entityType: 'staff_user',
          entityId: id,
          changes,
        });
      }
    });
    res.json(await q.getStaff(pool, id));
  });

  return router;
}
