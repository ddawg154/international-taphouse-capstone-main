import { ApiError } from '../lib/errors.js';

// Small in-memory rate limiter for the public write endpoints (spec §5,
// "proposed additions"). One API process is enough for a single bar; if the
// API ever runs on several instances, move this to the database or Redis.
export function rateLimit({ windowMs, max, key = (req) => req.ip, message = 'Too many requests, try again later' }) {
  const hits = new Map();

  setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [k, times] of hits) {
      const kept = times.filter((t) => t > cutoff);
      if (kept.length) hits.set(k, kept);
      else hits.delete(k);
    }
  }, windowMs).unref();

  return (req, res, next) => {
    const k = key(req);
    const now = Date.now();
    const times = (hits.get(k) ?? []).filter((t) => t > now - windowMs);
    if (times.length >= max) {
      res.set('Retry-After', String(Math.ceil((times[0] + windowMs - now) / 1000)));
      return next(new ApiError(429, 'rate_limited', message));
    }
    times.push(now);
    hits.set(k, times);
    return next();
  };
}
