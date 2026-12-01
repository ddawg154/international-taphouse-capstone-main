// Talks to the iTap API. Every error comes back as ApiError with the
// server's message and, for form errors, a `fields` object.

export const API_BASE = __API_BASE__;

export class ApiError extends Error {
  constructor(status, message, fields = {}, extra = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
    this.extra = extra;
  }
}

let onUnauthorized = () => {};
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

export async function api(path, { method = 'GET', body, token, query, signal } = {}) {
  const url = new URL(`${API_BASE}/api/v1${path}`, window.location.origin);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
  }
  let res;
  try {
    res = await fetch(url, {
      method,
      signal,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }

  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = data?.error ?? {};
    if (res.status === 401 && token) onUnauthorized();
    const { code, message, fields, ...extra } = e;
    throw new ApiError(res.status, message || `Request failed (${res.status})`, fields ?? {}, extra);
  }
  return data;
}

export function apiUrl(path) {
  return `${API_BASE}/api/v1${path}`;
}
