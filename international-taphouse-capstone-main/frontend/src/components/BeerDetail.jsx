import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { countryName, flag } from '../lib/site.js';
import { Modal } from './Modal.jsx';

// One id per visit (browser tab). It is random and never tied to a person.
function visitId() {
  try {
    let id = sessionStorage.getItem('itap.visit');
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem('itap.visit', id);
    }
    return id;
  } catch {
    return (window.__itapVisit ??= crypto.randomUUID());
  }
}

const counted = new Set();

// Proposal rule: a view counts only after the card has been open for 3
// seconds, and repeat views of the same drink in one visit are ignored.
function useViewTracking(beerId) {
  useEffect(() => {
    if (!beerId || counted.has(beerId)) return undefined;
    const t = setTimeout(() => {
      counted.add(beerId);
      api('/view-events', { method: 'POST', body: { beer_id: beerId, visit_id: visitId() } }).catch(() => {});
    }, 3000);
    return () => clearTimeout(t);
  }, [beerId]);
}

const CATEGORY_LABEL = { malt: 'Malt', hop: 'Hops', yeast: 'Yeast', adjunct: 'Added', other: 'Other' };

export function BeerDetail({ beerId, onClose }) {
  const [beer, setBeer] = useState(null);
  const [error, setError] = useState('');
  useViewTracking(beer ? beerId : null);

  useEffect(() => {
    const ctrl = new AbortController();
    setBeer(null);
    setError('');
    api(`/beers/${beerId}`, { signal: ctrl.signal })
      .then(setBeer)
      .catch((e) => e.name !== 'AbortError' && setError(e.message));
    return () => ctrl.abort();
  }, [beerId]);

  return (
    <Modal title={beer?.name ?? 'Drink details'} onClose={onClose}>
      {error && <p className="error">{error}</p>}
      {!beer && !error && <p className="muted">Loading…</p>}
      {beer && (
        <article className="beer-detail">
          <p className="beer-kicker">
            {beer.serving_type === 'draft'
              ? beer.status === 'available' && beer.tap_number
                ? `On tap · #${beer.tap_number}`
                : 'Draft'
              : 'Bottle'}
            {beer.status === 'archived' && <span className="pill chalk-orange">Not currently available</span>}
          </p>
          <h2 className="beer-title chalk-yellow">{beer.name}</h2>
          <p className="beer-brewery">
            {beer.brewery.name}
            <span className="muted">
              {' '}
              · {flag(beer.brewery.country_code)} {countryName(beer.brewery.country_code)}
            </span>
          </p>

          <dl className="beer-facts">
            <div>
              <dt>ABV</dt>
              <dd>{Number(beer.abv).toFixed(1)}%</dd>
            </div>
            <div>
              <dt>Style</dt>
              <dd>{beer.style?.name ?? '—'}</dd>
            </div>
            <div>
              <dt>Country</dt>
              <dd>{countryName(beer.brewery.country_code)}</dd>
            </div>
          </dl>

          <h3 className="detail-head chalk-cyan">Ingredients</h3>
          {beer.ingredients.length ? (
            <ul className="chips">
              {beer.ingredients.map((i) => (
                <li key={i.id} className={`chip cat-${i.category}`} title={CATEGORY_LABEL[i.category]}>
                  {i.name}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Not listed yet. Ask your bartender!</p>
          )}

          <h3 className="detail-head chalk-pink">The story</h3>
          <p className="beer-history">{beer.history || 'No history written for this one yet.'}</p>
        </article>
      )}
    </Modal>
  );
}
