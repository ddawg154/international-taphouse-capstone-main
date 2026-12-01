import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useRouter } from '../lib/router.jsx';
import { useSession } from '../lib/session.jsx';
import { MENU_EDITOR_EMAIL, SHARED_EMPLOYEE_EMAIL, useSiteInfo, useTitle } from '../lib/site.js';

// Employees and the manager each have their own sign-in screen and their own
// email + password. An employee account can't sign in on the manager screen,
// and the manager account can't sign in on the employee screen.
// fixedEmail: the card asks only for the password and signs in as this account.
function SignInCard({ portal, title, accent, color, blurb, fixedEmail = '' }) {
  const passwordOnly = Boolean(fixedEmail);
  const { signIn } = useSession();
  const { navigate } = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const id = (x) => `${portal}-${x}`;

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api('/auth/login', { method: 'POST', body: { email: passwordOnly ? fixedEmail : email.trim(), password, portal } });
      signIn({ token: res.token, expires_at: res.expires_at, user: res.user });
      navigate('/staff');
    } catch (err) {
      setError(err.message);
      setPassword('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={`plank big signin-card signin-${portal}`} onSubmit={submit}>
      <h2 className={`signin-title ${color}`}>
        {title} <span className="muted small">{accent}</span>
      </h2>
      <p className="muted small">{blurb}</p>
      {!passwordOnly && (
        <>
          <label htmlFor={id('email')}>Email</label>
          <input
            id={id('email')}
            type="email"
            autoComplete="username"
            inputMode="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </>
      )}
      <label htmlFor={id('password')} className={passwordOnly ? '' : 'mt'}>
        Password
      </label>
      <input
        id={id('password')}
        type="password"
        autoComplete="current-password"
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className={`btn block mt ${portal === 'manager' ? 'pink' : portal === 'menu' ? 'cyan' : 'yellow'}`} type="submit" disabled={busy}>
        {busy ? 'Signing in…' : portal === 'menu' ? 'Open the menu editor' : `Sign in as ${portal === 'manager' ? 'manager' : 'employee'}`}
      </button>
    </form>
  );
}

export function StaffLogin() {
  useTitle('Staff sign-in');
  const { session } = useSession();
  const { navigate } = useRouter();
  const { auth_mode: authMode } = useSiteInfo();

  useEffect(() => {
    if (session) navigate('/staff', { replace: true });
  }, [session]);

  return (
    <div className="staff-login">
      <h1 className="plank header-plank">
        Staff <span className="amp">Only</span>
      </h1>
      {authMode !== 'local' ? (
        <div className="plank big">
          <p className="notice">Password sign-in isn't turned on for this server.</p>
          <p className="muted">
            The API is running with SITE_AUTH_MODE={authMode}. Start it with SITE_AUTH_MODE=local (see backend/src/site/README.md).
          </p>
        </div>
      ) : (
        <div className="signin-grid three">
          <SignInCard
            portal="staff"
            title="Employee"
            accent="password only"
            color="chalk-yellow"
            blurb="The events calendar, drink requests and ideas for the bar, and drink analytics."
            fixedEmail={SHARED_EMPLOYEE_EMAIL}
          />
          <SignInCard
            portal="manager"
            title="Manager"
            accent="sign-in"
            color="chalk-pink"
            blurb="Booking requests, staff suggestions, the calendar, the draft and bottle lists, and staff accounts."
          />
          <SignInCard
            portal="menu"
            title="Menu Editor"
            accent="password only"
            color="chalk-cyan"
            blurb="Add and remove drinks on the Draft List and Bottle List."
            fixedEmail={MENU_EDITOR_EMAIL}
          />
        </div>
      )}
      <p className="center small mt on-steel">Forgot your password? Ask the manager to reset it.</p>
    </div>
  );
}
