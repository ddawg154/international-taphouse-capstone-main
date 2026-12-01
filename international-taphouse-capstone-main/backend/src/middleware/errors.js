import { ApiError, notFound } from '../lib/errors.js';

export function notFoundHandler(req, res, next) {
  next(notFound(`No route for ${req.method} ${req.path}`));
}

// eslint-disable-next-line no-unused-vars -- Express identifies error handlers by arity.
export function errorHandler(err, req, res, next) {
  if (err instanceof ApiError) {
    const body = { code: err.code, message: err.message, ...err.extra };
    if (err.fields) body.fields = err.fields;
    return res.status(err.status).json({ error: body });
  }

  // Raised by express.json() for a body that is not valid JSON.
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'malformed_json', message: 'Request body is not valid JSON' } });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'payload_too_large', message: 'Request body is too large' } });
  }

  console.error(err);
  return res.status(500).json({ error: { code: 'internal_error', message: 'Something went wrong' } });
}
