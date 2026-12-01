import { useMemo, useState } from 'react';
import { useSession } from '../../lib/session.jsx';
import { eventTypeLabel } from '../../lib/site.js';
import { useLoad } from './useStaffApi.js';

const pad = (n) => String(n).padStart(2, '0');
const ymd = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function todayCentral() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date());
}
function niceTime(t) {
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}${m ? `:${pad(m)}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}
function niceDay(d) {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

// Month calendar of booked events (booking requests the manager confirmed).
// The manager also sees requests that are still waiting, marked "pending".
export function EventCalendar() {
  const { session } = useSession();
  const isManager = session?.user.role === 'manager';
  const today = todayCentral();
  const [month, setMonth] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 }));
  const [picked, setPicked] = useState(null);

  const daysInMonth = new Date(Date.UTC(month.y, month.m + 1, 0)).getUTCDate();
  const firstWeekday = new Date(Date.UTC(month.y, month.m, 1)).getUTCDay();
  const from = ymd(month.y, month.m, 1);
  const to = ymd(month.y, month.m, daysInMonth);
  const { data, error, loading } = useLoad('/admin/events-calendar', { from, to }, [from]);

  const byDay = useMemo(() => {
    const map = new Map();
    for (const e of data?.events ?? []) {
      if (!map.has(e.event_date)) map.set(e.event_date, []);
      map.get(e.event_date).push(e);
    }
    return map;
  }, [data]);

  const step = (delta) => {
    setPicked(null);
    setMonth(({ y, m }) => {
      const d = new Date(Date.UTC(y, m + delta, 1));
      return { y: d.getUTCFullYear(), m: d.getUTCMonth() };
    });
  };
  const title = new Date(Date.UTC(month.y, month.m, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const cells = [...Array(firstWeekday).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  const events = data?.events ?? [];
  const shown = picked ? byDay.get(picked) ?? [] : events;

  return (
    <section>
      <div className="plank big flat cal-head">
        <button type="button" className="btn sm" onClick={() => step(-1)} aria-label="Previous month">
          ←
        </button>
        <h2 className="cal-title">{title}</h2>
        <button type="button" className="btn sm" onClick={() => step(1)} aria-label="Next month">
          →
        </button>
      </div>
      <p className="small on-steel">
        Booked events from the Book an Event form{isManager ? ', plus requests still waiting for you (marked pending)' : ''}. Tap a day
        to see its events.
      </p>
      {error && <p className="error">{error}</p>}

      <div className="plank big flat cal-grid" aria-busy={loading}>
        {DAYS.map((d) => (
          <div key={d} className="cal-dow">
            {d}
          </div>
        ))}
        {cells.map((day, i) => {
          if (!day) return <div key={`blank-${i}`} className="cal-cell blank" />;
          const date = ymd(month.y, month.m, day);
          const list = byDay.get(date) ?? [];
          return (
            <button
              key={date}
              type="button"
              className={`cal-cell ${date === today ? 'today' : ''} ${picked === date ? 'picked' : ''} ${list.length ? 'has' : ''}`}
              onClick={() => setPicked(picked === date ? null : date)}
              aria-label={`${niceDay(date)}: ${list.length} event${list.length === 1 ? '' : 's'}`}
            >
              <span className="cal-num">{day}</span>
              {list.slice(0, 3).map((e) => (
                <span key={e.id} className={`cal-chip ${e.status === 'new' ? 'pending' : ''}`}>
                  {niceTime(e.start_time)} {eventTypeLabel(e.event_type)}
                </span>
              ))}
              {list.length > 3 && <span className="cal-more">+{list.length - 3} more</span>}
              {list.length > 0 && <span className="cal-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      <h3 className="cal-list-title on-steel">{picked ? niceDay(picked) : `All events in ${title}`}</h3>
      {!loading && shown.length === 0 && <p className="on-steel muted">{picked ? 'Nothing booked this day.' : 'Nothing booked this month yet.'}</p>}
      <ul className="cal-list">
        {shown.map((e) => (
          <li key={e.id} className="plank cal-event">
            <div className="cal-event-when">
              <span className="chalk-yellow">{niceDay(e.event_date)}</span> · {niceTime(e.start_time)}
              {e.status === 'new' && <span className="pill chalk-yellow cal-pending">pending</span>}
            </div>
            <div>
              {eventTypeLabel(e.event_type)} · <strong>{e.party_size}</strong> people{e.contact_name ? ` · ${e.contact_name}` : ''}
            </div>
            {e.notes && <p className="muted small cal-notes">{e.notes}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
