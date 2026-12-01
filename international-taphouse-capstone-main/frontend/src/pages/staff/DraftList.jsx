import { useEffect, useMemo, useState } from 'react';
import { Modal } from '../../components/Modal.jsx';
import { countryName } from '../../lib/site.js';
import { useLoad, useLoadAll, useStaffApi } from './useStaffApi.js';

const TAP_COUNT = 59;

// Countries offered when adding a brewery (any other two-letter code can be typed).
const COUNTRIES = ['US', 'DE', 'BE', 'GB', 'IE', 'CZ', 'NL', 'FR', 'AT', 'DK', 'NO', 'SE', 'PL', 'IT', 'ES', 'JP', 'MX', 'CA', 'AU', 'NZ', 'SC'];

// Draft list screen (manager and the Menu Editor login) for what's on draft. Uses the existing staff API from
// backend/src/modules (beers, taps, breweries, styles, ingredients).
export function DraftList() {
  const onTap = useLoad('/admin/beers', { serving_type: 'draft', status: 'available', limit: 200 });
  const archived = useLoadAll('/admin/beers', { serving_type: 'draft', status: 'archived' });
  const [openTap, setOpenTap] = useState(null);
  const [filter, setFilter] = useState('');
  const [flash, setFlash] = useState('');

  const byTap = useMemo(() => {
    const m = new Map();
    for (const b of onTap.data?.beers ?? []) if (b.tap_number) m.set(b.tap_number, b);
    return m;
  }, [onTap.data]);
  const untapped = (onTap.data?.beers ?? []).filter((b) => !b.tap_number);
  const pouring = byTap.size;

  const reloadAll = (message) => {
    onTap.reload();
    archived.reload();
    setFlash(message);
    setTimeout(() => setFlash(''), 5000);
  };

  const f = filter.trim().toLowerCase();
  const taps = Array.from({ length: TAP_COUNT }, (_, i) => i + 1).filter((n) => {
    if (!f) return true;
    const b = byTap.get(n);
    return String(n) === f || (b && `${b.name} ${b.brewery_name} ${b.style_name ?? ''}`.toLowerCase().includes(f)) || (f === 'empty' && !b);
  });

  return (
    <section>
      <div className="plank big flat portal-toolbar">
        <div className="stat">
          <span className="stat-num chalk-yellow">
            {pouring}/{TAP_COUNT}
          </span>
          <span className="muted small">taps pouring</span>
        </div>
        <div className="grow">
          <label htmlFor="dl-filter">Find a tap or beer</label>
          <input id="dl-filter" type="search" placeholder='Tap number, beer, brewery, or "empty"' value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
      </div>
      <p className="small on-steel">
        Tap a tap to change its beer. Changes show on the public menu right away. (The draft board <em>photo</em> still
        updates once a day.)
      </p>
      {flash && (
        <p className="flash" role="status">
          {flash}
        </p>
      )}
      {(onTap.error || archived.error) && <p className="error">{onTap.error || archived.error}</p>}

      <ul className="tap-grid">
        {taps.map((n) => {
          const b = byTap.get(n);
          return (
            <li key={n}>
              <button type="button" className={`tap-tile plank ${b ? '' : 'empty'}`} onClick={() => setOpenTap(n)}>
                <span className="tap-no">#{n}</span>
                {b ? (
                  <>
                    <span className="tap-beer">{b.name}</span>
                    <span className="tap-brew muted small">
                      {b.brewery_name} · {Number(b.abv).toFixed(1)}%
                    </span>
                    {!b.details_complete && <span className="tap-flag chalk-orange small">needs details</span>}
                  </>
                ) : (
                  <span className="tap-beer muted">Empty</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {untapped.length > 0 && (
        <p className="small mt on-steel">
          {untapped.length} draft beer{untapped.length === 1 ? ' is' : 's are'} listed as available but not on a tap: {untapped.map((b) => b.name).join(', ')}.
        </p>
      )}

      {openTap && (
        <TapEditor
          tap={openTap}
          current={byTap.get(openTap)}
          choices={[...untapped, ...(archived.data?.beers ?? [])]}
          onClose={() => setOpenTap(null)}
          onDone={(message) => {
            setOpenTap(null);
            reloadAll(message);
          }}
        />
      )}
    </section>
  );
}

function TapEditor({ tap, current, choices, onClose, onDone }) {
  const call = useStaffApi();
  const [mode, setMode] = useState(current ? 'menu' : 'pick');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmEmpty, setConfirmEmpty] = useState(false);

  async function putOnTap(beerId, name) {
    setBusy(true);
    setError('');
    try {
      const res = await call(`/admin/taps/${tap}`, { method: 'PUT', body: { beer_id: beerId } });
      const out = res.outgoing ? ` ${res.outgoing.name} moved to the archive.` : '';
      onDone(`${name ?? res.incoming.name} is now on tap #${tap}.${out}`);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  async function emptyTap() {
    setBusy(true);
    setError('');
    try {
      await call(`/admin/taps/${tap}`, { method: 'DELETE' });
      onDone(`Tap #${tap} is empty. ${current.name} moved to the archive.`);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <Modal title={`Tap ${tap}`} onClose={onClose} wide>
      <h2 className="tap-editor-title">
        Tap <span className="chalk-yellow">#{tap}</span>
      </h2>
      <p className="muted">
        Now pouring:{' '}
        {current ? (
          <strong className="chalk-cyan">
            {current.name} <span className="muted">({current.brewery_name})</span>
          </strong>
        ) : (
          <em>nothing</em>
        )}
      </p>

      <div className="tabs mt">
        <button type="button" className={`btn sm ${mode === 'pick' ? 'on' : ''}`} onClick={() => setMode('pick')}>
          Beer we've had before
        </button>
        <button type="button" className={`btn sm ${mode === 'new' ? 'on' : ''}`} onClick={() => setMode('new')}>
          Brand-new beer
        </button>
        {current && (
          <button type="button" className={`btn sm ${mode === 'edit' ? 'on' : ''}`} onClick={() => setMode('edit')}>
            Edit details
          </button>
        )}
        {current && (
          <button type="button" className={`btn sm ${mode === 'menu' ? 'on' : ''}`} onClick={() => setMode('menu')}>
            Empty this tap
          </button>
        )}
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {mode === 'menu' && current && (
        <div className="mt">
          <p>Kicked keg with nothing to replace it yet? Empty the tap. {current.name} goes to the archive, so it can come back later.</p>
          {!confirmEmpty ? (
            <button type="button" className="btn" onClick={() => setConfirmEmpty(true)}>
              Empty tap #{tap}
            </button>
          ) : (
            <div className="row-gap">
              <button type="button" className="btn pink" disabled={busy} onClick={emptyTap}>
                Yes, empty it
              </button>
              <button type="button" className="btn sm" onClick={() => setConfirmEmpty(false)}>
                Never mind
              </button>
            </div>
          )}
        </div>
      )}

      {mode === 'pick' && <PickExisting choices={choices} busy={busy} onPick={(b) => putOnTap(b.id, b.name)} />}
      {mode === 'new' && <BeerForm tap={tap} busy={busy} setBusy={setBusy} setError={setError} onCreated={putOnTap} />}
      {mode === 'edit' && current && (
        <BeerForm
          key={current.id}
          tap={tap}
          editId={current.id}
          busy={busy}
          setBusy={setBusy}
          setError={setError}
          onSaved={(name) => onDone(`Saved the details for ${name}.`)}
        />
      )}
    </Modal>
  );
}

function PickExisting({ choices, busy, onPick }) {
  const [q, setQ] = useState('');
  const t = q.trim().toLowerCase();
  const list = choices.filter((b) => !t || `${b.name} ${b.brewery_name} ${b.style_name ?? ''}`.toLowerCase().includes(t)).slice(0, 60);
  return (
    <div className="mt">
      <label htmlFor="pick-q">Search past draft beers</label>
      <input id="pick-q" type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Beer or brewery name" />
      {choices.length === 0 && <p className="muted mt">No past draft beers yet. Use “Brand-new beer”.</p>}
      <ul className="pick-list">
        {list.map((b) => (
          <li key={b.id}>
            <button type="button" className="pick-row" disabled={busy} onClick={() => onPick(b)}>
              <span>
                <strong>{b.name}</strong> <span className="muted">· {b.brewery_name}</span>
              </span>
              <span className="muted small">
                {b.style_name ?? ''} {Number(b.abv).toFixed(1)}%
              </span>
            </button>
          </li>
        ))}
      </ul>
      {t && list.length === 0 && <p className="muted">No match. Add it as a brand-new beer.</p>}
    </div>
  );
}

// Adds a brand-new draft beer (then puts it on the tap), or with editId,
// edits the details of the beer that is already there.
export function BeerForm({ tap, editId, servingType = 'draft', busy, setBusy, setError, onCreated, onSaved }) {
  const call = useStaffApi();
  const breweries = useLoad('/admin/breweries');
  const styles = useLoad('/admin/styles');
  const ingredients = useLoad('/admin/ingredients', { is_active: 'true' });
  const [f, setF] = useState({ name: '', brewery_id: '', style_id: '', abv: '', history: '' });
  const [ing, setIng] = useState(new Set());
  const [newBrewery, setNewBrewery] = useState({ name: '', country_code: 'US', city: '' });
  const [fields, setFields] = useState({});
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const addingBrewery = f.brewery_id === 'new';
  const [loaded, setLoaded] = useState(!editId);

  useEffect(() => {
    if (!editId) return;
    call(`/admin/beers/${editId}`)
      .then((b) => {
        setF({
          name: b.name,
          brewery_id: String(b.brewery.id),
          style_id: b.style ? String(b.style.id) : '',
          abv: String(b.abv),
          history: b.history ?? '',
        });
        setIng(new Set(b.ingredients.map((i) => i.id)));
        setLoaded(true);
      })
      .catch((e) => setError(e.message));
  }, [editId]);

  const grouped = useMemo(() => {
    const g = {};
    for (const cat of ['malt', 'hop', 'yeast', 'adjunct', 'other']) g[cat] = [];
    for (const i of ingredients.data?.ingredients ?? []) (g[i.category] ??= []).push(i);
    return Object.fromEntries(Object.entries(g).filter(([, list]) => list.length));
  }, [ingredients.data]);

  async function submit(e) {
    e.preventDefault();
    const errs = {};
    if (!f.name.trim()) errs.name = 'Beer name is required';
    if (!f.brewery_id) errs.brewery_id = 'Pick the brewery';
    if (addingBrewery && !newBrewery.name.trim()) errs.brewery_name = 'Brewery name is required';
    if (addingBrewery && !/^[A-Za-z]{2}$/.test(newBrewery.country_code)) errs.country_code = 'Two-letter country code';
    const abv = Number(f.abv);
    if (f.abv === '' || !(abv >= 0 && abv <= 70)) errs.abv = 'ABV between 0 and 70';
    setFields(errs);
    if (Object.keys(errs).length) return;

    setBusy(true);
    setError('');
    try {
      let breweryId = Number(f.brewery_id);
      if (addingBrewery) {
        try {
          const b = await call('/admin/breweries', {
            method: 'POST',
            body: { name: newBrewery.name.trim(), country_code: newBrewery.country_code, city: newBrewery.city.trim() || null },
          });
          breweryId = b.id;
        } catch (err) {
          if (err.status === 409 && err.extra.existing_id) breweryId = err.extra.existing_id;
          else throw err;
        }
      }
      const details = {
        name: f.name.trim(),
        brewery_id: breweryId,
        style_id: f.style_id ? Number(f.style_id) : null,
        abv: Math.round(abv * 100) / 100,
        ingredient_ids: [...ing],
        history: f.history.trim() || null,
      };
      if (editId) {
        await call(`/admin/beers/${editId}`, { method: 'PATCH', body: details });
        onSaved(details.name);
        return;
      }
      let beerId;
      try {
        const beer = await call('/admin/beers', {
          method: 'POST',
          body: { ...details, serving_type: servingType },
        });
        beerId = beer.id;
      } catch (err) {
        // Already in the database: use the existing one.
        if (err.status === 409 && err.extra.existing_id) beerId = err.extra.existing_id;
        else throw err;
      }
      await onCreated(beerId, f.name.trim());
    } catch (err) {
      setFields(err.fields ?? {});
      setError(err.message);
      setBusy(false);
    }
  }

  const fe = (k) => fields[k] && <span className="field-error">{fields[k]}</span>;
  if (!loaded) return <p className="muted mt">Loading…</p>;

  return (
    <form className="mt new-beer" onSubmit={submit} noValidate>
      <div className="grid-2">
        <div>
          <label htmlFor="nb-name">{servingType === 'bottle' ? 'Drink name *' : 'Beer name *'}</label>
          <input id="nb-name" type="text" maxLength={200} value={f.name} onChange={set('name')} autoFocus />
          {fe('name')}
        </div>
        <div>
          <label htmlFor="nb-abv">ABV % *</label>
          <input id="nb-abv" type="number" inputMode="decimal" step="0.1" min="0" max="70" value={f.abv} onChange={set('abv')} />
          {fe('abv')}
        </div>
        <div>
          <label htmlFor="nb-brewery">Brewery *</label>
          <select id="nb-brewery" value={f.brewery_id} onChange={set('brewery_id')}>
            <option value="">Choose…</option>
            <option value="new">+ Add a new brewery</option>
            {breweries.data?.breweries.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.country_code})
              </option>
            ))}
          </select>
          {fe('brewery_id')}
        </div>
        <div>
          <label htmlFor="nb-style">Style</label>
          <select id="nb-style" value={f.style_id} onChange={set('style_id')}>
            <option value="">Choose… (can add later)</option>
            {styles.data?.styles.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {addingBrewery && (
        <fieldset className="sub-fieldset">
          <legend className="chalk-cyan">New brewery</legend>
          <div className="grid-3">
            <div>
              <label htmlFor="nb-bname">Brewery name *</label>
              <input id="nb-bname" type="text" value={newBrewery.name} onChange={(e) => setNewBrewery((x) => ({ ...x, name: e.target.value }))} />
              {fe('brewery_name')}
            </div>
            <div>
              <label htmlFor="nb-bcountry">Country *</label>
              <input
                id="nb-bcountry"
                type="text"
                list="nb-countries"
                maxLength={2}
                value={newBrewery.country_code}
                onChange={(e) => setNewBrewery((x) => ({ ...x, country_code: e.target.value.toUpperCase() }))}
              />
              <datalist id="nb-countries">
                {COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {countryName(c)}
                  </option>
                ))}
              </datalist>
              <span className="hint">{countryName(newBrewery.country_code)}</span>
              {fe('country_code')}
            </div>
            <div>
              <label htmlFor="nb-bcity">City</label>
              <input id="nb-bcity" type="text" value={newBrewery.city} onChange={(e) => setNewBrewery((x) => ({ ...x, city: e.target.value }))} />
            </div>
          </div>
        </fieldset>
      )}

      <fieldset className="sub-fieldset">
        <legend className="chalk-cyan">Ingredients (tap to pick)</legend>
        {Object.entries(grouped).map(([cat, list]) => (
          <div key={cat} className="ing-group">
            <span className="muted small ing-cat">{cat}</span>
            <div className="chips">
              {list.map((i) => {
                const on = ing.has(i.id);
                return (
                  <button
                    key={i.id}
                    type="button"
                    className={`chip pick ${on ? 'on' : ''}`}
                    aria-pressed={on}
                    onClick={() =>
                      setIng((s) => {
                        const n = new Set(s);
                        if (on) n.delete(i.id);
                        else n.add(i.id);
                        return n;
                      })
                    }
                  >
                    {i.name}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        {ingredients.data && ingredients.data.ingredients.length === 0 && <p className="muted small">No ingredients set up yet.</p>}
      </fieldset>

      <label htmlFor="nb-history">History / story (shown on the menu)</label>
      <textarea id="nb-history" rows={3} maxLength={5000} value={f.history} onChange={set('history')} placeholder="Where it's from, what makes it special…" />

      <button className="btn yellow block mt" type="submit" disabled={busy}>
        {busy ? 'Saving…' : editId ? 'Save details' : servingType === 'bottle' ? 'Add to the bottle list' : `Save and put on tap #${tap}`}
      </button>
      <p className="muted small">
        Style, ingredients, and history can be left blank and filled in later with “Edit details”. Until then the beer is
        marked “needs details”.
      </p>
    </form>
  );
}
