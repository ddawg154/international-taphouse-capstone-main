import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { flag } from '../lib/site.js';

function servedAs(p) {
  if (p.serving_type === 'draft') return p.tap_number ? `On tap #${p.tap_number}` : 'On tap';
  return 'Bottle';
}

// "Staff Picks Today" on the Menu page: each employee's favorite drink of the day.
// Shows nothing on days without picks. Tapping a pick opens the drink's card.
export function StaffPicks({ onOpen }) {
  const [picks, setPicks] = useState([]);
  useEffect(() => {
    api('/staff-picks')
      .then((d) => setPicks(d.picks))
      .catch(() => setPicks([]));
  }, []);
  if (!picks.length) return null;

  return (
    <section className="staff-picks" aria-label="Staff picks today">
      <h2 className="staff-picks-title on-steel">
        <span className="chalk-yellow">★</span> Staff Picks <span className="chalk-yellow">Today</span>
      </h2>
      <ul className="staff-picks-list">
        {picks.map((p) => (
          <li key={p.id}>
            <button type="button" className="staff-pick plank" onClick={() => onOpen(p.beer_id)}>
              <span className="staff-pick-who chalk-pink">{p.staff_name}'s pick</span>
              <span className="staff-pick-beer">{p.beer_name}</span>
              <span className="muted small">
                {p.brewery_name}
                {p.style_name ? ` · ${p.style_name}` : ''} · {Number(p.abv).toFixed(1)}% {flag(p.country_code)}
              </span>
              {p.note && <span className="staff-pick-note">“{p.note}”</span>}
              <span className="staff-pick-served chalk-cyan small">{servedAs(p)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
