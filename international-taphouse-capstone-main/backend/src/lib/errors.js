// Every error the API returns goes through this class so responses share one
// shape: { "error": { code, message, fields? } }.
export class ApiError extends Error {
  // extra: further keys merged into the error body, e.g. { existing_id }.
  constructor(status, code, message, fields, extra) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.extra = extra;
  }
}

export const badRequest = (message, fields) => new ApiError(400, 'validation_failed', message, fields);
export const unauthorized = (message = 'Missing or invalid credentials') =>
  new ApiError(401, 'unauthorized', message);
export const forbidden = (message = 'Not allowed') => new ApiError(403, 'forbidden', message);
export const notFound = (message = 'Not found') => new ApiError(404, 'not_found', message);
export const conflict = (message, extra) => new ApiError(409, 'conflict', message, undefined, extra);
export const unprocessable = (message, fields) => new ApiError(422, 'rule_violation', message, fields);
