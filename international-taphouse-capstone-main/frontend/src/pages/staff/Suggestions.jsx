import { useState } from 'react';
import { useSession } from '../../lib/session.jsx';
import { useLoad, useStaffApi } from './useStaffApi.js';

const KINDS = { drink: 'Drink request', idea: 'Idea for the bar' };

function when(ts) {
  return new Date(ts).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' });
}

// Employees send drink requests and ideas for the bar; the manager reads them
// here and checks them off.
export function Suggestions() {
  const { session } = useSession();
  const isManager = session?.user.role === 'manager';
  const call = useStaffApi();
  const [filter, setFilter] = useState('new');
  const { data, error, reload } = useLoad('/admin/suggestions', isManager && filter ? { status: filter } : {}, [filter]);
  const [form, setForm] = useState({ kind: 'drink', body: '', submitted_name: '' });
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState({ ok: '', err: '' });
  const [busy, setBusy] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  async function remove(id) {
    setBusy(id);
    try {
      await call(`/admin/suggestions/${id}`, { method: 'DELETE' });
      setConfirmDelete(null);
      reload();
    } catch (err) {
      setMsg({ ok: '', err: err.message });
    } finally {
      setBusy(null);
    }
  }

  async function send(e) {
    e.preventDefault();
    if (!form.body.trim()) return setMsg({ ok: '', err: 'Write your suggestion first.' });
    setSending(true);
    setMsg({ ok: '', err: '' });
    try {
      await call('/admin/suggestions', {
        method: 'POST',
        body: { kind: form.kind, body: form.body.trim(), submitted_name: form.submitted_name.trim() || null },
      });
      setForm((f) => ({ ...f, body: '' }));
      setMsg({ ok: 'Sent to the manager. Thanks!', err: '' });
      reload();
    } catch (err) {
      setMsg({ ok: '', err: err.message });
    } finally {
      setSending(false);
    }
  }

  async function mark(id, status) {
    setBusy(id);
    try {
      await call(`/admin/suggestions/${id}`, { method: 'PATCH', body: { status } });
      reload();
    } catch (err) {
      setMsg({ ok: '', err: err.message });
    } finally {
      setBusy(null);
    }
  }

  const list = data?.suggestions ?? [];

  return (
    <div className={isManager ? '' : 'cols suggest-cols'}>
      {!isManager && (
        <section>
          <form className="plank big flat" onSubmit={send}>
            <h2 className="chalk-yellow suggest-title">Suggest something</h2>
            <p className="muted small">A drink you think we should carry, or an idea for the bar. It goes straight to the manager.</p>
            <label htmlFor="sg-kind">What is it?</label>
            <select id="sg-kind" value={form.kind} onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}>
              <option value="drink">{KINDS.drink}</option>
              <option value="idea">{KINDS.idea}</option>
            </select>
            <label htmlFor="sg-body" className="mt">
              {form.kind === 'drink' ? 'Which drink, and why?' : 'Your idea'}
            </label>
            <textarea
              id="sg-body"
              rows={4}
              maxLength={1000}
              value={form.body}
              onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
              placeholder={form.kind === 'drink' ? 'e.g. Bell’s Hopslam on tap. Customers keep asking for it.' : 'e.g. A Mizzou game-day special.'}
            />
            <label htmlFor="sg-name" className="mt">
              Your name (optional)
            </label>
            <input id="sg-name" type="text" maxLength={60} value={form.submitted_name} onChange={(e) => setForm((f) => ({ ...f, submitted_name: e.target.value }))} />
            {msg.err && <p className="error">{msg.err}</p>}
            {msg.ok && <p className="flash">{msg.ok}</p>}
            <button className="btn yellow block mt" type="submit" disabled={sending}>
              {sending ? 'Sending…' : 'Send to the manager'}
            </button>
          </form>
        </section>
      )}

      <section>
        {isManager ? (
          <div className="plank big flat portal-toolbar">
            <div>
              <label htmlFor="sg-filter">Show</label>
              <select id="sg-filter" value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="new">New</option>
                <option value="done">Done</option>
                <option value="">All</option>
              </select>
            </div>
            <p className="muted small grow">Drink requests and ideas from staff. Mark one done once you've handled it.</p>
          </div>
        ) : (
          <h2 className="plank header-plank">
            Already <span className="amp">sent</span>
          </h2>
        )}
        {isManager && msg.err && <p className="error">{msg.err}</p>}
        {error && <p className="error">{error}</p>}
        {data && list.length === 0 && <p className="on-steel">{isManager ? 'Nothing here.' : 'No suggestions sent yet.'}</p>}
        <ul className="booking-list">
          {list.map((g) => (
            <li key={g.id} className="plank big booking">
              <div className="booking-top">
                <span className={g.kind === 'drink' ? 'chalk-cyan suggest-kind' : 'chalk-pink suggest-kind'}>{KINDS[g.kind]}</span>
                <span className={`pill ${g.status === 'new' ? 'chalk-yellow' : 'chalk-green'}`}>{g.status === 'new' ? 'new' : 'done'}</span>
              </div>
              <p className="suggest-body">{g.body}</p>
              <div className="muted small">
                {g.submitted_name ? `From ${g.submitted_name} · ` : ''}
                {when(g.created_at)}
                {g.status === 'done' && g.handled_by_name ? ` · handled by ${g.handled_by_name}` : ''}
              </div>
              {isManager && (
                <div className="booking-actions">
                  {g.status === 'new' ? (
                    <button type="button" className="btn sm green" disabled={busy === g.id} onClick={() => mark(g.id, 'done')}>
                      Mark done
                    </button>
                  ) : (
                    <button type="button" className="btn sm" disabled={busy === g.id} onClick={() => mark(g.id, 'new')}>
                      Move back to new
                    </button>
                  )}
                  {confirmDelete === g.id ? (
                    <>
                      <button type="button" className="btn sm pink" disabled={busy === g.id} onClick={() => remove(g.id)}>
                        Yes, delete it
                      </button>
                      <button type="button" className="btn sm" onClick={() => setConfirmDelete(null)}>
                        Keep it
                      </button>
                    </>
                  ) : (
                    <button type="button" className="btn sm pink" onClick={() => setConfirmDelete(g.id)}>
                      Delete
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
