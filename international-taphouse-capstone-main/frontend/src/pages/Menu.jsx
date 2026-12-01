import { useEffect, useMemo, useState } from 'react';
import { BeerDetail } from '../components/BeerDetail.jsx';
import { DraftBoard } from '../components/DraftBoard.jsx';
import { StaffPicks } from '../components/StaffPicks.jsx';
import { api } from '../lib/api.js';
import { countryName, flag, useTitle } from '../lib/site.js';

const TABS = [
  { id: 'draft', label: 'On Draft', query: { serving_type: 'draft', status: 'available' } },
  { id: 'bottle', label: 'Bottles', query: { serving_type: 'bottle', status: 'available' } },
  { id: 'archive', label: 'Rotated Off', query: { status: 'archived' } },
];
const PAGE = 100;

function useDebounced(value, ms) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function Menu() {
  useTitle('Menu');
  const params = new URLSearchParams(window.location.search);
  const [tab, setTab] = useState(TABS.find((t) => t.id === params.get('tab'))?.id ?? 'draft');
  const [search, setSearch] = useState('');
  const [styleId, setStyleId] = useState('');
  const [country, setCountry] = useState('');
  const [filters, setFilters] = useState({ styles: [], countries: [] });
  const [beers, setBeers] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);
  const q = useDebounced(search.trim(), 250);
  const current = TABS.find((t) => t.id === tab);

  // Keep the tab in the address so it can be shared or bookmarked.
  useEffect(() => {
    const url = tab === 'draft' ? '/menu' : `/menu?tab=${tab}`;
    window.history.replaceState({}, '', url);
  }, [tab]);

  useEffect(() => {
    setStyleId('');
    setCountry('');
    api('/menu/filters', { query: current.query })
      .then(setFilters)
      .catch(() => setFilters({ styles: [], countries: [] }));
  }, [tab]);

  const query = useMemo(
    () => ({ ...current.query, q: q.length ? q : undefined, style_id: styleId, country_code: country }),
    [tab, q, styleId, country],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError('');
    api('/beers', { query: { ...query, limit: PAGE }, signal: ctrl.signal })
      .then((d) => {
        setBeers(d.beers);
        setTotal(d.total);
      })
      .catch((e) => e.name !== 'AbortError' && setError(e.message))
      .finally(() => !ctrl.signal.aborted && setLoading(false));
    return () => ctrl.abort();
  }, [query]);

  const loadMore = async () => {
    setLoading(true);
    try {
      const d = await api('/beers', { query: { ...query, limit: PAGE, offset: beers.length } });
      setBeers((b) => [...b, ...d.beers]);
      setTotal(d.total);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const filtered = q || styleId || country;

  return (
    <div className="menu-page">
      <h1 className="plank header-plank">
        The <span className="amp">Menu</span>
      </h1>

      <StaffPicks onOpen={setOpenId} />

      <div className="tabs menu-tabs" role="tablist" aria-label="Menu sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`btn sm ${tab === t.id ? 'on' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'draft' && (
        <details className="plank big flat board-details" open={window.innerWidth > 700}>
          <summary className="chalk-yellow">Today's draft board (photo)</summary>
          <DraftBoard />
        </details>
      )}

      <div className="plank big flat menu-filters">
        <div className="filter-search">
          <label htmlFor="menu-search">Search by beer or brewery</label>
          <input
            id="menu-search"
            type="search"
            placeholder={tab === 'bottle' ? 'e.g. Chimay, stout, Belgium…' : 'e.g. Guinness, IPA, Boulevard…'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoComplete="off"
            enterKeyHint="search"
          />
        </div>
        <div className="filter-selects">
          <div>
            <label htmlFor="menu-style">Style</label>
            <select id="menu-style" value={styleId} onChange={(e) => setStyleId(e.target.value)}>
              <option value="">All styles</option>
              {filters.styles.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="menu-country">Country</label>
            <select id="menu-country" value={country} onChange={(e) => setCountry(e.target.value)}>
              <option value="">All countries</option>
              {filters.countries.map((c) => (
                <option key={c} value={c}>
                  {countryName(c)}
                </option>
              ))}
            </select>
          </div>
        </div>
        {filtered && (
          <button
            type="button"
            className="btn sm clear-filters"
            onClick={() => {
              setSearch('');
              setStyleId('');
              setCountry('');
            }}
          >
            Clear
          </button>
        )}
      </div>

      <p className="small result-count on-steel" aria-live="polite">
        {loading && !beers.length ? 'Loading…' : `${total} ${total === 1 ? 'drink' : 'drinks'}`}
        {tab === 'archive' && ' that have rotated off. Not available right now, but they may come back.'}
      </p>

      {error && <p className="error">{error}</p>}

      <ul className="beer-list">
        {beers.map((b) => (
          <li key={b.id}>
            <button type="button" className="beer-row plank" onClick={() => setOpenId(b.id)}>
              <span className="beer-tap">
                {b.serving_type === 'draft' && b.tap_number ? `#${b.tap_number}` : b.serving_type === 'bottle' ? '🍾' : '—'}
              </span>
              <span className="beer-main">
                <span className="beer-name">{b.name}</span>
                <span className="beer-sub">
                  {b.brewery_name}
                  {b.style_name && <span className="beer-style"> · {b.style_name}</span>}
                </span>
              </span>
              <span className="beer-country" title={countryName(b.country_code)}>
                {flag(b.country_code)} <span className="cc">{b.country_code}</span>
              </span>
              <span className="beer-abv">{Number(b.abv).toFixed(1)}%</span>
            </button>
          </li>
        ))}
      </ul>

      {!loading && !error && beers.length === 0 && (
        <div className="plank big flat center">
          <p className="notice">Nothing matches that.</p>
          <p className="muted">Try a different spelling, or clear the filters.</p>
        </div>
      )}

      {beers.length < total && (
        <div className="center mt">
          <button type="button" className="btn" onClick={loadMore} disabled={loading}>
            {loading ? 'Loading…' : `Show more (${total - beers.length} left)`}
          </button>
        </div>
      )}

      {openId && <BeerDetail beerId={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}
