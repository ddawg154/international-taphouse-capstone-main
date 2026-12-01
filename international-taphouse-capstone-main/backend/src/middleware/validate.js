import { badRequest } from '../lib/errors.js';

function toFields(issues) {
  const fields = {};
  for (const issue of issues) {
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) fields[key] = 'unknown field';
    } else {
      fields[issue.path.join('.') || '_'] = issue.message;
    }
  }
  return fields;
}

// Parses req[source] with a Zod schema and stores the result on
// req.valid[source]. Handlers read from req.valid, never from the raw input.
function validate(source, schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req[source] ?? {});
    if (!result.success) {
      const fields = toFields(result.error.issues);
      const [name, message] = Object.entries(fields)[0];
      return next(badRequest(`${name}: ${message}`, fields));
    }
    req.valid = { ...req.valid, [source]: result.data };
    return next();
  };
}

export const validateQuery = (schema) => validate('query', schema);
export const validateBody = (schema) => validate('body', schema);
export const validateParams = (schema) => validate('params', schema);
