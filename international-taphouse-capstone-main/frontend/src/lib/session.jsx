// The signed-in staff member. Kept in sessionStorage, so closing the tab (or
// the shared bar computer's browser) signs them out.
import { createContext, useContext, useEffect, useState } from 'react';
import { setUnauthorizedHandler } from './api.js';

const KEY = 'itap.staff.session';
const SessionContext = createContext(null);

function load() {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    if (s && new Date(s.expires_at) > new Date()) return s;
  } catch {
    /* storage blocked or bad value */
  }
  return null;
}

export function SessionProvider({ children }) {
  const [session, setSession] = useState(load);

  const save = (next) => {
    setSession(next);
    try {
      if (next) sessionStorage.setItem(KEY, JSON.stringify(next));
      else sessionStorage.removeItem(KEY);
    } catch {
      /* private mode: stays in memory only */
    }
  };

  useEffect(() => {
    setUnauthorizedHandler(() => save(null));
  }, []);

  // Sign out automatically when the token expires.
  useEffect(() => {
    if (!session) return undefined;
    const ms = new Date(session.expires_at) - new Date();
    const t = setTimeout(() => save(null), Math.max(0, Math.min(ms, 2 ** 31 - 1)));
    return () => clearTimeout(t);
  }, [session]);

  return (
    <SessionContext.Provider
      value={{
        session,
        signIn: (s) => save(s),
        updateToken: (token, expires_at) => save({ ...session, token, expires_at }),
        signOut: () => save(null),
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export const useSession = () => useContext(SessionContext);
