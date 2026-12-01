import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useLoad, useStaffApi } from './useStaffApi.js';

// Employees choose their favorite drink of the day. Today's picks show in their
// own "Staff Picks Today" section on the public Menu page and clear at midnight.
export function StaffPick() {
  const call = useStaffApi();
  const today = useLoad('/admin/staff-picks');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [beer, setBeer] = useState(null);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState({ ok: '', err: '' });
  const [busy, setBusy] = useState(false);

  // Search the drinks that are on the menu right now.
  useEffect(() => {
    const term = search.trim();
    if (beer || term.length < 2) return setResults([]);
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api('/beers', { query: { q: term, status: 'available', limit: 8 }, signal: ctrl.signal })
        .then((d) => setResults(d.beers))
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [search, beer]);

  async function submit(e) {
    e.preventDefault();
    if (!beer) return setMsg({ ok: '', err: 'Pick a drink from the menu first.' });
    if (!name.trim()) return setMsg({ ok: '', err: 'Add your name so customers know whose pick it is.' });
    setBusy(true);
    setMsg({ ok: '', err: '' });
    try {
      await call('/admin/staff-picks', { method: 'POST', body: { beer_id: beer.id, staff_name: name.trim(), note: note.trim() || null } });
      setMsg({ ok: `${beer.name} is on the menu as your pick today.`, err: '' });
      setBeer(null);
      setSearch('');
      setNote('');
      today.reload();
    } catch (err) {
      setMsg({ ok: '', err: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    try {
      await call(`/admin/staff-picks/${id}`, { method: 'DELETE' });
      today.reload();
    } catch (err) {
      setMsg({ ok: '', err: err.message });
    }
  }

  const picks = today.data?.picks ?? [];

  return (
    <div className="cols suggest-cols">
      <section>
        <form className="plank big flat" onSubmit={submit}>
          <h2 className="chalk-yellow suggest-title">Your pick of the day</h2>
          <p className="muted small">
            Choose your favorite drink today. It shows in the <strong>Staff Picks Today</strong> section of the Menu
            page until midnight.
          </p>

          <label htmlFor="sp-search">Drink</label>
          {beer ? (
            <div className="sp-chosen">
              <span>
                <strong>{beer.name}</strong> <span className="muted">· {beer.brewery_name}</span>
              </span>
              <button type="button" className="btn sm" onClick={() => setBeer(null)}>
                Change
              </button>
            </div>
          ) : (
            <>
              <input id="sp-search" type="search" placeholder="Start typing a beer or brewery…" value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" />
              {results.length > 0 && (
                <ul className="pick-list">
                  {results.map((b) => (
                    <li key={b.id}>
                      <button type="button" className="pick-row" onClick={() => setBeer(b)}>
                        <span>
                          <strong>{b.name}</strong> <span className="muted">· {b.brewery_name}</span>
                        </span>
                        <span className="muted small">
                          {b.serving_type === 'draft' ? 'Draft' : 'Bottle'} · {Number(b.abv).toFixed(1)}%
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {search.trim().length >= 2 && results.length === 0 && <p className="muted small">No drink on the menu matches that.</p>}
            </>
          )}

          <label htmlFor="sp-name" className="mt">
            Your name (shown on the menu)
          </label>
          <input id="sp-name" type="text" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" />

          <label htmlFor="sp-note" className="mt">
            Why you love it (optional)
          </label>
          <input id="sp-note" type="text" maxLength={200} placeholder="e.g. Perfect after a long shift." value={note} onChange={(e) => setNote(e.target.value)} />

          {msg.err && <p className="error">{msg.err}</p>}
          {msg.ok && <p className="flash">{msg.ok}</p>}
          <button className="btn yellow block mt" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Put it on the menu'}
          </button>
        </form>
      </section>

      <section>
        <h2 className="plank header-plank">
          Today's <span className="amp">picks</span>
        </h2>
        {today.error && <p className="error">{today.error}</p>}
        {today.data && picks.length === 0 && <p className="on-steel">No picks yet today.</p>}
        <ul className="booking-list">
          {picks.map((p) => (
            <li key={p.id} className="plank big booking">
              <div className="booking-top">
                <span className="suggest-kind chalk-pink">{p.staff_name}</span>
                {p.can_remove && (
                  <button type="button" className="btn sm" onClick={() => remove(p.id)}>
                    Remove
                  </button>
                )}
              </div>
              <div>
                <strong>{p.beer_name}</strong> <span className="muted">· {p.brewery_name}</span>
              </div>
              {p.note && <p className="muted small suggest-body">“{p.note}”</p>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
