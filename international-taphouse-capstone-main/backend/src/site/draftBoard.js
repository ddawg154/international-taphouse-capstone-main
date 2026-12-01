// The draft board picture, served through the API so that:
//  - it changes exactly once every 24 hours (at DRAFT_BOARD_REFRESH_HOUR in
//    SITE_TIME_ZONE, 11 AM Central by default, before the bar opens);
//  - an https site can show it even though the source is plain http
//    (browsers block or auto-upgrade http images on https pages).
//
// The source is the same image the current iTap website links to.

import { Router } from 'express';

function localParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour'), min: get('minute'), s: get('second') };
}

// "YYYY-MM-DD" of the most recent refresh. Before the refresh hour, the
// picture still belongs to the previous day.
export function boardDay(now, { timeZone, refreshHour }) {
  const p = localParts(now, timeZone);
  const day = new Date(Date.UTC(p.y, p.m - 1, p.d));
  if (p.h < refreshHour) day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

// Seconds until the next refresh, so browsers and CDNs cache it until then.
export function secondsUntilRefresh(now, { timeZone, refreshHour }) {
  const p = localParts(now, timeZone);
  const elapsed = p.h * 3600 + p.min * 60 + p.s;
  const target = refreshHour * 3600;
  const wait = target > elapsed ? target - elapsed : 86400 - elapsed + target;
  return Math.max(60, wait);
}

export function draftBoardRoutes({ sourceUrl, timeZone, refreshHour, fetchImpl = fetch, now = () => new Date() }) {
  const router = Router();
  const opts = { timeZone, refreshHour };
  let cache = null; // { day, body, contentType }
  let inFlight = null;
  let lastFailure = null; // don't hammer the source while it is down

  async function load(day) {
    const res = await fetchImpl(sourceUrl, { signal: AbortSignal.timeout(10000), cache: 'no-store' });
    if (!res.ok) throw new Error(`Draft board source answered ${res.status}`);
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) throw new Error(`Draft board source sent ${contentType}`);
    const body = Buffer.from(await res.arrayBuffer());
    if (body.length > 15 * 1024 * 1024) throw new Error('Draft board image is too large');
    cache = { day, body, contentType };
    return cache;
  }

  // GET /api/v1/draft-board.jpg
  router.get('/', async (req, res) => {
    const day = boardDay(now(), opts);
    const recentlyFailed = lastFailure && now() - lastFailure < 5 * 60 * 1000;
    if ((!cache || cache.day !== day) && !recentlyFailed) {
      inFlight ??= load(day).finally(() => {
        inFlight = null;
      });
      try {
        await inFlight;
        lastFailure = null;
      } catch (err) {
        lastFailure = now();
        console.error(`Draft board refresh failed: ${err.message}`);
      }
    }

    if (!cache) {
      res.set('Cache-Control', 'no-store');
      return res.status(502).json({ error: { code: 'draft_board_unavailable', message: 'The draft board picture could not be loaded' } });
    }

    const fresh = cache.day === day;
    res.set({
      'Content-Type': cache.contentType,
      // A stale copy (source down) is retried in 5 minutes instead of a day.
      'Cache-Control': `public, max-age=${fresh ? secondsUntilRefresh(now(), opts) : 300}`,
      'X-Draft-Board-Day': cache.day,
    });
    return res.send(cache.body);
  });

  return router;
}
