import { useEffect, useState } from 'react';
import { Link, useRouter } from '../lib/router.jsx';
import { SITE } from '../lib/site.js';

const NAV = [
  { to: '/', label: 'Home' },
  { to: '/menu', label: 'Menu' },
  { to: '/book', label: 'Book an Event' },
  { to: '/trivia', label: 'Trivia' },
  { to: '/quiz', label: 'Drink Finder' },
  // Employee, Manager, and Menu Editor sign-in (or the portal, once signed in).
  { to: '/staff', label: 'Staff Login' },
];

export function Layout({ children }) {
  const { path } = useRouter();
  const [open, setOpen] = useState(false);
  const isHome = path === '/';

  useEffect(() => setOpen(false), [path]);

  // Close the phone menu with Escape.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const active = (to) => (to === '/' ? path === '/' : path.startsWith(to));

  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className={`site-bar ${open ? 'menu-open' : ''}`}>
        <div className="wrap site-bar-inner">
          <Link className="brand" to="/" aria-label="iTAP Columbia home">
            <span className="wordmark"><span className="i">i</span>TAP</span>
            <span className="brand-sub">
              <span className="trivia">{SITE.location}</span>
              <span className="tag">craft beer · cocktails · wine · bourbon</span>
            </span>
          </Link>

          <button
            className="nav-toggle"
            type="button"
            aria-expanded={open}
            aria-controls="site-nav"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((o) => !o)}
          >
            <span className="burger" aria-hidden="true"><span /><span /><span /></span>
          </button>

          <nav id="site-nav" className={`site-nav ${open ? 'open' : ''}`} aria-label="Main">
            {NAV.map((item) =>
              item.href ? (
                <a key={item.label} href={item.href} className="nav-link">
                  {item.label}
                </a>
              ) : (
                <Link
                  key={item.label}
                  to={item.to}
                  className={`nav-link ${active(item.to) ? 'on' : ''}`}
                  aria-current={active(item.to) ? 'page' : undefined}
                >
                  {item.label}
                </Link>
              ),
            )}
          </nav>
        </div>
      </header>

      <main id="main" className={isHome ? 'page-home' : 'board'}>
        {isHome ? children : <div className="steel">{children}</div>}
      </main>

      <footer className="site-foot">
        <div className="wrap foot-grid">
          <div className="foot-brand">
            <span className="wordmark sm"><span className="i">i</span>TAP</span>
            <p>International Tap House · Columbia, MO</p>
            <p className="muted">{SITE.where}</p>
            <a href={`mailto:${SITE.email}`}>{SITE.email}</a>
          </div>
          <div>
            <h3 className="foot-head">Hours</h3>
            <ul className="foot-list">
              {SITE.hours.map((h) => (
                <li key={h.days}>
                  {h.days} <span className="chalk-yellow">· {h.opens} – {h.closes}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="foot-head">Visit</h3>
            <ul className="foot-list">
              <li><Link to="/menu">Menu</Link></li>
              <li><Link to="/book">Book an event</Link></li>
              <li><Link to="/trivia">Trivia</Link></li>
              <li><Link to="/quiz">Drink Finder</Link></li>
            </ul>
          </div>
          <div>
            <h3 className="foot-head">Follow</h3>
            <ul className="foot-list">
              <li><a href={SITE.links.facebook} rel="noopener" target="_blank">Facebook</a></li>
              <li><a href={SITE.links.instagram} rel="noopener" target="_blank">Instagram</a></li>
              <li><a href={SITE.links.twitter} rel="noopener" target="_blank">Twitter</a></li>
              <li><a href={SITE.links.giftCards} rel="noopener" target="_blank">Gift cards</a></li>
            </ul>
          </div>
        </div>
        <div className="wrap foot-bottom">
          <span>© {new Date().getFullYear()} International Tap House Columbia</span>
          <Link to="/staff">Staff sign-in</Link>
        </div>
      </footer>
    </>
  );
}

export function Plank({ title, accent, children, className = '', flat = false, as: Tag = 'section', ...rest }) {
  return (
    <Tag className={className} {...rest}>
      {title && (
        <h2 className="plank header-plank">
          {title} {accent && <span className="amp">{accent}</span>}
        </h2>
      )}
      <div className={`plank big ${flat ? 'flat' : ''}`}>{children}</div>
    </Tag>
  );
}
