import { useState } from 'react';
import { Modal } from '../../components/Modal.jsx';
import { BeerForm } from './DraftList.jsx';
import { useLoadAll, useStaffApi } from './useStaffApi.js';

// Bottle list screen (manager and the Menu Editor login): add a new bottle,
// take one off the menu, or bring back one we've carried before. Removed
// bottles are archived, not deleted, so they keep their details.
export function Bottles() {
  const call = useStaffApi();
  const onMenu = useLoadAll('/admin/beers', { serving_type: 'bottle', status: 'available' });
  const removed = useLoadAll('/admin/beers', { serving_type: 'bottle', status: 'archived' });
  const [filter, setFilter] = useState('');
  const [flash, setFlash] = useState('');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [editId, setEditId] = useState(null);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const reloadAll = (message) => {
    onMenu.reload();
    removed.reload();
    setFlash(message);
    setTimeout(() => setFlash(''), 5000);
  };

  async function change(beer, action) {
    setBusyId(beer.id);
    setError('');
    try {
      await call(`/admin/beers/${beer.id}/${action}`, { method: 'POST' });
      reloadAll(action === 'archive' ? `${beer.name} was taken off the menu.` : `${beer.name} is back on the menu.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId(null);
      setConfirmId(null);
    }
  }

  const t = filter.trim().toLowerCase();
  const match = (b) => !t || `${b.name} ${b.brewery_name} ${b.style_name ?? ''}`.toLowerCase().includes(t);
  const list = (onMenu.data?.beers ?? []).filter(match);
  const past = (removed.data?.beers ?? []).filter(match);

  const closeForm = () => {
    setAdding(false);
    setEditId(null);
    setFormBusy(false);
    setFormError('');
  };

  return (
    <section>
      <div className="plank big flat portal-toolbar">
        <div className="stat">
          <span className="stat-num chalk-yellow">{onMenu.data?.beers.length ?? '…'}</span>
          <span className="muted small">bottles on the menu</span>
        </div>
        <div className="grow">
          <label htmlFor="bl-filter">Find a bottle</label>
          <input id="bl-filter" type="search" placeholder="Drink, brewery, or style" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        <button type="button" className="btn yellow" onClick={() => setAdding(true)}>
          + Add a new bottle
        </button>
      </div>
      <p className="small on-steel">Changes show on the public menu right away. Removed bottles can be brought back any time.</p>

      {flash && (
        <p className="flash" role="status">
          {flash}
        </p>
      )}
      {(error || onMenu.error || removed.error) && (
        <p className="error" role="alert">
          {error || onMenu.error || removed.error}
        </p>
      )}

      <ul className="bottle-list">
        {list.map((b) => (
          <li key={b.id} className="plank bottle-row">
            <div className="bottle-main">
              <span className="bottle-name">{b.name}</span>
              <span className="muted small">
                {b.brewery_name}
                {b.style_name ? ` · ${b.style_name}` : ''} · {Number(b.abv).toFixed(1)}%
                {!b.details_complete && <span className="chalk-orange"> · needs details</span>}
              </span>
            </div>
            <div className="bottle-actions">
              <button type="button" className="btn sm" onClick={() => setEditId(b.id)}>
                Edit
              </button>
              {confirmId === b.id ? (
                <>
                  <button type="button" className="btn sm pink" disabled={busyId === b.id} onClick={() => change(b, 'archive')}>
                    Yes, remove
                  </button>
                  <button type="button" className="btn sm" onClick={() => setConfirmId(null)}>
                    Cancel
                  </button>
                </>
              ) : (
                <button type="button" className="btn sm pink" onClick={() => setConfirmId(b.id)}>
                  Remove
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {onMenu.data && list.length === 0 && <p className="on-steel">{t ? 'No bottles match.' : 'No bottles on the menu yet.'}</p>}

      {past.length > 0 && (
        <details className="plank big flat mt">
          <summary>Removed bottles ({past.length})</summary>
          <ul className="bottle-list mt">
            {past.map((b) => (
              <li key={b.id} className="bottle-row past">
                <div className="bottle-main">
                  <span className="bottle-name">{b.name}</span>
                  <span className="muted small">
                    {b.brewery_name} · {Number(b.abv).toFixed(1)}%
                  </span>
                </div>
                <div className="bottle-actions">
                  <button type="button" className="btn sm green" disabled={busyId === b.id} onClick={() => change(b, 'restore')}>
                    Bring back
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}

      {(adding || editId) && (
        <Modal title={editId ? 'Edit bottle' : 'Add a bottle'} onClose={closeForm} wide>
          <h2 className="tap-editor-title">
            {editId ? 'Edit' : 'Add a'} <span className="chalk-yellow">bottle</span>
          </h2>
          {formError && (
            <p className="error" role="alert">
              {formError}
            </p>
          )}
          <BeerForm
            key={editId ?? 'new'}
            editId={editId ?? undefined}
            servingType="bottle"
            busy={formBusy}
            setBusy={setFormBusy}
            setError={setFormError}
            onCreated={async (_id, name) => {
              closeForm();
              reloadAll(`${name} was added to the bottle list.`);
            }}
            onSaved={(name) => {
              closeForm();
              reloadAll(`Saved the details for ${name}.`);
            }}
          />
        </Modal>
      )}
    </section>
  );
}
