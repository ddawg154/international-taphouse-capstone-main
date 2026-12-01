import { useState } from 'react';
import { Modal } from '../../components/Modal.jsx';
import { useSession } from '../../lib/session.jsx';
import { useLoad, useStaffApi } from './useStaffApi.js';

// Manager only: add employees, reset passwords, turn accounts off and on.
export function Accounts() {
  const call = useStaffApi();
  const { session } = useSession();
  const { data, error, reload } = useLoad('/admin/staff');
  const [form, setForm] = useState({ display_name: '', email: '', role: 'staff', password: '' });
  const [formErr, setFormErr] = useState({});
  const [msg, setMsg] = useState({ ok: '', err: '' });
  const [resetFor, setResetFor] = useState(null);
  const [resetPw, setResetPw] = useState('');

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function add(e) {
    e.preventDefault();
    setFormErr({});
    setMsg({ ok: '', err: '' });
    try {
      const u = await call('/admin/staff', { method: 'POST', body: { ...form, email: form.email.trim(), display_name: form.display_name.trim() } });
      setMsg({ ok: `Added ${u.display_name}. Give them their email and the temporary password; they can change it under My Password.`, err: '' });
      setForm({ display_name: '', email: '', role: 'staff', password: '' });
      reload();
    } catch (err) {
      setFormErr(err.fields);
      setMsg({ ok: '', err: err.message });
    }
  }

  async function patch(id, body, okText) {
    setMsg({ ok: '', err: '' });
    try {
      await call(`/admin/staff/${id}`, { method: 'PATCH', body });
      setMsg({ ok: okText, err: '' });
      reload();
      return true;
    } catch (err) {
      setMsg({ ok: '', err: err.message });
      return false;
    }
  }

  return (
    <section className="cols accounts-cols">
      <div>
        <h2 className="plank header-plank">
          Staff <span className="amp">Accounts</span>
        </h2>
        {error && <p className="error">{error}</p>}
        {msg.err && <p className="error" role="alert">{msg.err}</p>}
        {msg.ok && <p className="flash" role="status">{msg.ok}</p>}
        <ul className="account-list">
          {data?.staff.map((u) => {
            const me = u.id === session.user.id;
            return (
              <li key={u.id} className={`plank big account ${u.is_active ? '' : 'inactive'}`}>
                <div className="account-main">
                  <span className="account-name">
                    {u.display_name} {me && <span className="muted small">(you)</span>}
                  </span>
                  <span className="muted small">{u.email}</span>
                </div>
                <span className={`pill ${u.role === 'manager' ? 'chalk-pink' : 'chalk-yellow'}`}>{u.role === 'manager' ? 'manager' : 'employee'}</span>
                {!u.is_active && <span className="pill muted">turned off</span>}
                {!me && (
                  <div className="account-actions">
                    <button type="button" className="btn sm" onClick={() => setResetFor(u)}>
                      Reset password
                    </button>
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => patch(u.id, { is_active: !u.is_active }, `${u.display_name} is now ${u.is_active ? 'turned off' : 'turned back on'}.`)}
                    >
                      {u.is_active ? 'Turn off' : 'Turn on'}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <aside>
        <h2 className="plank header-plank">
          Add <span className="amp">Someone</span>
        </h2>
        <form className="plank big" onSubmit={add} noValidate>
          <label htmlFor="ac-name">Name</label>
          <input id="ac-name" type="text" required maxLength={100} value={form.display_name} onChange={set('display_name')} />
          {formErr.display_name && <span className="field-error">{formErr.display_name}</span>}
          <label htmlFor="ac-email" className="mt">
            Email (they sign in with this)
          </label>
          <input id="ac-email" type="email" required value={form.email} onChange={set('email')} />
          {formErr.email && <span className="field-error">{formErr.email}</span>}
          <label htmlFor="ac-role" className="mt">
            Role
          </label>
          <select id="ac-role" value={form.role} onChange={set('role')}>
            <option value="staff">Employee</option>
            <option value="manager">Manager</option>
          </select>
          <label htmlFor="ac-pw" className="mt">
            Temporary password (10+ characters)
          </label>
          <input id="ac-pw" type="text" autoComplete="off" required value={form.password} onChange={set('password')} />
          {formErr.password && <span className="field-error">{formErr.password}</span>}
          <button className="btn pink block mt" type="submit">
            Add account
          </button>
        </form>
      </aside>

      {resetFor && (
        <Modal title="Reset password" onClose={() => setResetFor(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (await patch(resetFor.id, { password: resetPw }, `New password set for ${resetFor.display_name}. They've been signed out everywhere.`)) {
                setResetFor(null);
                setResetPw('');
              }
            }}
          >
            <h2 className="chalk-yellow" style={{ fontFamily: 'var(--font-marker)', fontSize: 24 }}>
              New password for {resetFor.display_name}
            </h2>
            <label htmlFor="rs-pw">Temporary password (10+ characters)</label>
            <input id="rs-pw" type="text" autoComplete="off" minLength={10} required value={resetPw} onChange={(e) => setResetPw(e.target.value)} />
            {msg.err && <p className="error">{msg.err}</p>}
            <button className="btn yellow block mt" type="submit" disabled={resetPw.length < 10}>
              Set password
            </button>
          </form>
        </Modal>
      )}
    </section>
  );
}
