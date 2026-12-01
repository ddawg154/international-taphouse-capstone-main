import { useState } from 'react';
import { DraftBoard } from '../components/DraftBoard.jsx';
import { Link } from '../lib/router.jsx';
import { SITE, useTitle } from '../lib/site.js';

function Photo({ src }) {
  const [ok, setOk] = useState(true);
  if (!ok) return null;
  return <img className="photo" src={src} alt="Inside iTap Columbia" loading="lazy" onError={() => setOk(false)} />;
}

// Which opening time applies today, using Columbia's time zone.
function todaysHours() {
  const day = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'America/Chicago' }).format(new Date());
  const weekend = ['Fri', 'Sat', 'Sun'].includes(day);
  const h = SITE.hours[weekend ? 1 : 0];
  return { day, opens: h.opens, closes: h.closes };
}

const year = SITE.opened.match(/\d{4}/)?.[0] ?? '';

const FEATURES = [
  {
    to: '/menu',
    color: 'yellow',
    title: 'The Menu',
    text: 'Search every beer. Tap one to see its ABV, ingredients, brewery, country, and story.',
    cta: 'Browse the menu',
  },
  {
    to: '/book',
    color: 'pink',
    title: 'Events',
    text: "Birthdays, work nights, group outings. Send a request and we'll get back to you.",
    cta: 'Request a date',
  },
  {
    to: '/quiz',
    color: 'cyan',
    title: 'Drink Finder',
    text: 'Not sure what to order? Answer a few questions and get a match.',
    cta: 'Take the quiz',
  },
  {
    href: SITE.links.passport,
    external: true,
    color: 'green',
    title: 'Passport Program',
    text: 'Drink your way around the world and earn rewards.',
    cta: 'Learn more',
  },
];

function Feature({ f }) {
  const body = (
    <>
      <span className={`feature-title chalk-${f.color}`}>{f.title}</span>
      <span className="feature-text">{f.text}</span>
      <span className={`feature-cta chalk-${f.color}`}>
        {f.cta} <span aria-hidden="true">→</span>
      </span>
    </>
  );
  const cls = `feature card accent-${f.color}`;
  if (f.to) return <Link className={cls} to={f.to}>{body}</Link>;
  return (
    <a className={cls} href={f.href} {...(f.external ? { target: '_blank', rel: 'noopener' } : {})}>
      {body}
    </a>
  );
}

export function Home() {
  useTitle('');
  const today = todaysHours();

  return (
    <div className="home">
      {/* ---------- Hero: fills the first screen on a computer ---------- */}
      <section className="hero-board">
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <p className="eyebrow">Columbia, MO · Since {year}</p>
            <h1 className="hero-title">
              Better beer for the <span className="chalk-yellow underline">best people</span>
            </h1>
            <p className="hero-lede">
              <strong className="chalk-pink">59 rotating taps</strong> and{' '}
              <strong className="chalk-green">hundreds of bottles</strong> from around the world, on the edge of
              campus on South 9th Street.
            </p>
            <div className="hero-actions">
              <Link className="btn solid" to="/menu">
                See what's on tap
              </Link>
              <Link className="btn pink" to="/book">
                Book an event
              </Link>
              <Link className="btn cyan" to="/quiz">
                Find your drink
              </Link>
            </div>
          </div>

          <aside className="today card" aria-label="Today at iTap">
            <p className="today-label">Today</p>
            <p className="today-open">
              Open <span className="chalk-yellow">{today.opens}</span> to <span className="chalk-yellow">{today.closes}</span>
            </p>
            <ul className="today-list">
              {SITE.hours.map((h) => (
                <li key={h.days}>
                  <span>{h.days}</span>
                  <span className="chalk-yellow">
                    {h.opens} – {h.closes}
                  </span>
                </li>
              ))}
            </ul>
            <div className="today-trivia">
              <span className="chalk-green">Trivia night</span>
              <span className="muted">Six rounds and a live leaderboard. Join from your phone.</span>
            </div>
            <Link className="btn green block" to="/trivia">
              Play trivia
            </Link>
          </aside>
        </div>

        <div className="wrap">
          <ul className="stats" aria-label="iTap at a glance">
            <li><span className="stat-big chalk-yellow">59</span><span>rotating taps</span></li>
            <li><span className="stat-big chalk-pink">100s</span><span>of bottles</span></li>
            <li><span className="stat-big chalk-cyan">{year}</span><span>serving COMO</span></li>
            <li><span className="stat-big chalk-green">Mizzou</span><span>alumni owned</span></li>
          </ul>
        </div>
        <div className="chalk-ledge" aria-hidden="true" />
      </section>

      {/* ---------- Draft board ---------- */}
      <section className="home-section">
        <div className="wrap">
          <header className="section-head">
            <p className="eyebrow">Updated daily at 11 AM</p>
            <h2 className="section-title">
              On tap <span className="chalk-yellow">today</span>
            </h2>
          </header>
          <div className="card board-card">
            <DraftBoard compact />
            <div className="board-card-actions">
              <Link className="btn solid" to="/menu">
                Search the full menu
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- Features ---------- */}
      <section className="home-section alt">
        <div className="wrap">
          <header className="section-head">
            <p className="eyebrow">More than a beer list</p>
            <h2 className="section-title">
              Plan your <span className="chalk-pink">visit</span>
            </h2>
          </header>
          <div className="features">
            {FEATURES.map((f) => (
              <Feature key={f.title} f={f} />
            ))}
          </div>
        </div>
      </section>

      {/* ---------- About ---------- */}
      <section className="home-section">
        <div className="wrap about-grid">
          <div>
            <header className="section-head left">
              <p className="eyebrow">Our story</p>
              <h2 className="section-title">
                About <span className="chalk-cyan">iTap COMO</span>
              </h2>
            </header>
            <p className="about-text">
              International Tap House Columbia opened in {SITE.opened}. Both owners are Mizzou alumni. With 59
              taps and hundreds of bottles of local and international beer, our job is helping you find one
              you'll love.
            </p>
            <div className="row-gap mt">
              <a className="btn sm" href={SITE.links.giftCards} target="_blank" rel="noopener">
                Gift cards
              </a>
              <a className="btn sm" href={SITE.links.buyOnline} target="_blank" rel="noopener">
                Buy online
              </a>
              <a className="btn sm" href={`mailto:${SITE.email}`}>
                Email us
              </a>
            </div>
          </div>
          <div className="photos">
            {SITE.photos.map((src) => (
              <Photo key={src} src={src} />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
