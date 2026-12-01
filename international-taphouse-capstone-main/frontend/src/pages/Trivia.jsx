import { useRef, useState } from 'react';
import { QRCode } from '../components/QRCode.jsx';
import { useSiteInfo, useTitle } from '../lib/site.js';

// The first screen when someone opens Trivia: Player or Admin.
//   Player → straight to the trivia app's join screen.
//   Admin  → enter the host password here; it is sent to the trivia app's
//            own /admin/login, which opens the host panel when it is right
//            (and shows its own "Wrong password." screen when it isn't).
// The trivia app itself (itap-trivia/) is unchanged.
export function Trivia() {
  useTitle('Trivia');
  const { trivia_url: triviaUrl } = useSiteInfo();
  const [mode, setMode] = useState('choose'); // choose | admin
  const [password, setPassword] = useState('');
  const pwRef = useRef(null);

  const chooseAdmin = () => {
    setMode('admin');
    setTimeout(() => pwRef.current?.focus(), 0);
  };

  return (
    <div className="trivia-choose">
      <h1 className="plank header-plank">
        Trivia <span className="amp">Night</span>
      </h1>

      {mode === 'choose' ? (
        <>
          <p className="center lead on-steel">Who's playing?</p>
          <div className="choose-grid">
            <a className="choose-card plank big" href={`${triviaUrl}/`}>
              <span className="choose-icon" aria-hidden="true">
                🍻
              </span>
              <span className="choose-title chalk-yellow">Player</span>
              <span className="choose-text">Name your team and jump in.</span>
              <span className="btn yellow block">I'm playing</span>
            </a>
            <button type="button" className="choose-card plank big" onClick={chooseAdmin}>
              <span className="choose-icon" aria-hidden="true">
                🎤
              </span>
              <span className="choose-title chalk-pink">Admin</span>
              <span className="choose-text">Run the game: start rounds, fix scores.</span>
              <span className="btn pink block">I'm the host</span>
            </button>
          </div>
          <div className="plank big flat trivia-qr">
            <QRCode text={`${triviaUrl}/`} size={220} label="QR code that opens the trivia team sign-up" />
            <div className="trivia-qr-text">
              <h2 className="chalk-yellow trivia-qr-title">Scan to play</h2>
              <p>Point your phone's camera at the code. It opens trivia right where you name your team.</p>
              <p className="muted small">
                Or type <span className="trivia-qr-url">{triviaUrl}</span> into your phone's browser.
              </p>
              {/localhost|127\.0\.0\.1/.test(triviaUrl) && (
                <p className="notice small">
                  Phones can't open this address. Start the site with start-website.command so the code uses this
                  computer's Wi-Fi address.
                </p>
              )}
            </div>
          </div>
          <p className="center small mt on-steel">
            Just watching? <a href={`${triviaUrl}/watch`}>Follow the scores</a>. Trivia runs on the bar's Wi-Fi during
            trivia night.
          </p>
        </>
      ) : (
        <div className="narrow-sm">
          <form className="plank big" method="post" action={`${triviaUrl}/admin/login`}>
            <h2 className="chalk-pink" style={{ fontFamily: 'var(--font-marker)', fontSize: 28 }}>
              Host only
            </h2>
            <label htmlFor="trivia-admin-password">Admin password</label>
            <input
              id="trivia-admin-password"
              ref={pwRef}
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <div className="mt">
              <button className="btn pink block" type="submit" disabled={!password}>
                Unlock the host panel
              </button>
            </div>
            <p className="center small mt">
              <button type="button" className="linklike" onClick={() => setMode('choose')}>
                ← Back
              </button>
            </p>
          </form>
        </div>
      )}
    </div>
  );
}
