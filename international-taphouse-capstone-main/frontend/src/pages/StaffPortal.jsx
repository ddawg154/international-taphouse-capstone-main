import { useEffect, useState } from 'react';
import { useRouter } from '../lib/router.jsx';
import { useSession } from '../lib/session.jsx';
import { isMenuEditor, isSharedEmployee, useTitle } from '../lib/site.js';
import { api } from '../lib/api.js';
import { Accounts } from './staff/Accounts.jsx';
import { Analytics } from './staff/Analytics.jsx';
import { Bookings } from './staff/Bookings.jsx';
import { Bottles } from './staff/Bottles.jsx';
import { EventCalendar } from './staff/EventCalendar.jsx';
import { StaffPick } from './staff/StaffPick.jsx';
import { Suggestions } from './staff/Suggestions.jsx';
import { DraftList } from './staff/DraftList.jsx';
import { MyPassword } from './staff/MyPassword.jsx';

// In this order. The first one a login can open is where it lands after signing in:
// the manager lands on Booking Requests, employees on the Event Calendar.
const SECTIONS = [
  { id: 'bookings', label: 'Booking Requests', managerOnly: true, count: 'bookings', Component: Bookings },
  { id: 'calendar', label: 'Event Calendar', Component: EventCalendar },
  { id: 'pick', label: 'Pick of the Day', Component: StaffPick },
  { id: 'suggestions', label: 'Suggestions', count: 'suggestions', Component: Suggestions },
  // The drink lists: the manager, and the password-only Menu Editor login.
  { id: 'drafts', label: 'Draft List', drinks: true, Component: DraftList },
  { id: 'bottles', label: 'Bottle List', drinks: true, Component: Bottles },
  { id: 'analytics', label: 'Analytics', Component: Analytics },
  { id: 'accounts', label: 'Staff Accounts', managerOnly: true, Component: Accounts },
  // Not for the shared Employee login: everyone uses that password.
  { id: 'password', label: 'My Password', personal: true, Component: MyPassword },
];

// How many booking requests and suggestions are waiting, for the manager's tabs.
function useWaitingCounts(token, enabled) {
  const [counts, setCounts] = useState({});
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    const load = () =>
      Promise.all([
        api('/admin/booking-requests', { token, query: { status: 'new', when: 'upcoming', limit: 1 } }),
        api('/admin/suggestions', { token, query: { status: 'new' } }),
      ])
        .then(([b, s]) => live && setCounts({ bookings: b.total, suggestions: s.suggestions.length }))
        .catch(() => {});
    load();
    const t = setInterval(load, 60 * 1000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [token, enabled]);
  return counts;
}

export function StaffPortal() {
  useTitle('Staff portal');
  const { session, signOut } = useSession();
  const { navigate } = useRouter();
  const isManager = session?.user.role === 'manager';
  const menuEditor = isMenuEditor(session?.user);
  const sharedEmployee = isSharedEmployee(session?.user);
  const sections = menuEditor
    ? SECTIONS.filter((s) => s.drinks)
    : SECTIONS.filter((s) => isManager || (!s.managerOnly && !s.drinks && !(sharedEmployee && s.personal)));
  const counts = useWaitingCounts(session?.token, isManager);
  const [current, setCurrent] = useState(() => {
    const hash = window.location.hash.slice(1);
    return sections.find((s) => s.id === hash)?.id ?? sections[0]?.id;
  });

  useEffect(() => {
    if (!session) navigate('/staff/login', { replace: true });
  }, [session]);

  // Follow back/forward and typed #section changes; ignore sections this role can't open.
  useEffect(() => {
    const onHash = () => {
      const want = window.location.hash.slice(1);
      if (sections.some((s) => s.id === want)) setCurrent(want);
      else if (current) window.history.replaceState({}, '', `/staff#${current}`);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [current, isManager]);

  // Keep the open section in the address (only while signed in and on /staff).
  useEffect(() => {
    if (session && current && window.location.pathname === '/staff') window.history.replaceState({}, '', `/staff#${current}`);
  }, [current, session]);

  if (!session) return null;
  const Section = sections.find((s) => s.id === current)?.Component ?? sections[0].Component;

  return (
    <div className="portal">
      <div className="portal-head">
        <h1 className="plank header-plank">
          {menuEditor ? 'Menu' : isManager ? 'Manager' : 'Staff'} <span className="amp">{menuEditor ? 'Editor' : 'Portal'}</span>
        </h1>
        <div className="portal-who on-steel">
          <span>
            Signed in as <strong className={isManager ? 'chalk-pink' : 'chalk-yellow'}>{session.user.display_name}</strong>
          </span>
          <button
            type="button"
            className="btn sm"
            onClick={() => {
              signOut();
              navigate('/staff/login');
            }}
          >
            Sign out
          </button>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Portal sections">
        {sections.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={current === s.id}
            className={`btn sm ${current === s.id ? 'on' : ''}`}
            onClick={() => setCurrent(s.id)}
          >
            {s.label}
            {s.count && counts[s.count] > 0 && <span className="tab-count">{counts[s.count]}</span>}
          </button>
        ))}
      </div>

      <Section />
    </div>
  );
}
