import { useState } from 'react';
import { useSession } from '../../lib/session.jsx';
import { useStaffApi } from './useStaffApi.js';

export function MyPassword() {
  const call = useStaffApi();
  const { updateToken } = useSession();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [msg, setMsg] = useState({ ok: '', err: '' });

  async function submit(e) {
    e.preventDefault();
    if (next.length < 10) return setMsg({ ok: '', err: 'New password must be at least 10 characters.' });
    if (next !== again) return setMsg({ ok: '', err: "The new passwords don't match." });
    try {
      const res = await call('/admin/me/password', { method: 'POST', body: { current_password: cur, new_password: next } });
      updateToken(res.token, res.expires_at);
      setCur('');
      setNext('');
      setAgain('');
      setMsg({ ok: 'Password changed. Any other devices you were signed in on are now signed out.', err: '' });
    } catch (err) {
      setMsg({ ok: '', err: err.message });
    }
  }

  return (
    <section className="narrow-sm">
      <form className="plank big" onSubmit={submit}>
        <h2 className="chalk-yellow" style={{ fontFamily: 'var(--font-marker)', fontSize: 26 }}>
          Change my password
        </h2>
        <label htmlFor="pw-cur">Current password</label>
        <input id="pw-cur" type="password" autoComplete="current-password" required value={cur} onChange={(e) => setCur(e.target.value)} />
        <label htmlFor="pw-new" className="mt">
          New password (10+ characters)
        </label>
        <input id="pw-new" type="password" autoComplete="new-password" required minLength={10} value={next} onChange={(e) => setNext(e.target.value)} />
        <label htmlFor="pw-again" className="mt">
          New password again
        </label>
        <input id="pw-again" type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} />
        {msg.err && <p className="error" role="alert">{msg.err}</p>}
        {msg.ok && <p className="chalk-green mt" role="status">{msg.ok}</p>}
        <button className="btn yellow block mt" type="submit">
          Save new password
        </button>
      </form>
    </section>
  );
}
