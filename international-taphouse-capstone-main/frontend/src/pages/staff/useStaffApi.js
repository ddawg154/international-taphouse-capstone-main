import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useSession } from '../../lib/session.jsx';

// api() with the signed-in staff member's token.
export function useStaffApi() {
  const { session } = useSession();
  return useCallback((path, opts = {}) => api(path, { ...opts, token: session?.token }), [session?.token]);
}

// Loads `path` and reloads whenever `deps` change or reload() is called.
export function useLoad(path, query, deps = []) {
  const call = useStaffApi();
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const [n, setN] = useState(0);

  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true, error: '' }));
    call(path, { query })
      .then((data) => live && setState({ data, error: '', loading: false }))
      .catch((e) => live && setState({ data: null, error: e.message, loading: false }));
    return () => {
      live = false;
    };
  }, [path, n, ...deps]);

  return { ...state, reload: () => setN((x) => x + 1) };
}

// Like useLoad, but follows `offset` until every row is loaded (the API sends
// at most 200 per request). Returns { data: { beers, total } }.
export function useLoadAll(path, query, deps = []) {
  const call = useStaffApi();
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const [n, setN] = useState(0);

  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true, error: '' }));
    (async () => {
      const beers = [];
      let total = Infinity;
      while (beers.length < total) {
        const page = await call(path, { query: { ...query, limit: 200, offset: beers.length } });
        total = page.total ?? page.beers.length;
        beers.push(...page.beers);
        if (page.beers.length === 0) break;
      }
      return { beers, total: beers.length };
    })()
      .then((data) => live && setState({ data, error: '', loading: false }))
      .catch((e) => live && setState({ data: null, error: e.message, loading: false }));
    return () => {
      live = false;
    };
  }, [path, n, ...deps]);

  return { ...state, reload: () => setN((x) => x + 1) };
}
