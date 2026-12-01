import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import {
  emptyAnswers,
  hasEnoughAnswers,
  makeDrink,
  pickView,
  quizCandidates,
  similarCandidates,
  whyForQuiz,
  whyForSimilar,
} from '../lib/drinkFinder.js';
import { countryName, useTitle } from '../lib/site.js';

// The questions and their answers, in the order they are asked.
const FLAVORS = [
  ['hoppy-bitter', 'Hoppy and bitter'],
  ['malty-sweet', 'Malty and sweet'],
  ['fruity', 'Fruity'],
  ['sour', 'Sour and tart'],
  ['crisp-light', 'Crisp and light'],
  ['dark-roasty', 'Dark and roasty'],
];
const BODIES = [
  ['light', 'Light'],
  ['medium', 'Medium'],
  ['full', 'Full-bodied'],
];
const STRENGTHS = [
  ['low', 'Sessionable, under 5%'],
  ['mid', 'Middle of the road, 5–8%'],
  ['high', 'Bring the heat, 8%+'],
];
const SERVINGS = [
  ['tap', 'Draft'],
  ['bottle', 'Bottle'],
  ['either', "Either's fine"],
];
const DIETARY = [
  ['gluten', 'Gluten-free only'],
  ['dairy', 'No dairy/lactose'],
  ['nuts', 'No nuts'],
];

const HAD_KEY = 'itap_had_it_v1';
const PAGE = 200;
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Custom scroll with a controllable duration (native smooth scroll can't be slowed down).
function smoothScrollTo(target, duration) {
  const startY = window.scrollY;
  const distance = target.getBoundingClientRect().top + window.scrollY - 16 - startY;
  const startTime = performance.now();
  function step(now) {
    const progress = Math.min((now - startTime) / duration, 1);
    const eased = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;
    window.scrollTo(0, startY + distance * eased);
    if (progress < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function loadHad() {
  const map = new Map();
  try {
    JSON.parse(localStorage.getItem(HAD_KEY) || '[]').forEach((o) => {
      if (o && o.k) map.set(o.k, o.n || o.k);
    });
  } catch {
    // Storage blocked or unreadable: start empty.
  }
  return map;
}
function saveHad(map) {
  try {
    localStorage.setItem(HAD_KEY, JSON.stringify([...map].map(([k, n]) => ({ k, n }))));
  } catch {
    // If storage is blocked the list still works for this visit.
  }
}

// The whole menu, available and rotated off, from the same API the Menu page uses.
async function loadMenu(signal) {
  const out = [];
  for (const status of ['available', 'archived']) {
    for (let offset = 0; ; offset += PAGE) {
      const d = await api('/beers', { query: { status, limit: PAGE, offset }, signal });
      d.beers.forEach((b) => out.push(makeDrink(b, status === 'archived')));
      if (offset + PAGE >= d.total || d.beers.length === 0) break;
    }
  }
  return out;
}

function Choices({ label, group, role, options, value, onPick, firstRef }) {
  const radio = role === 'radiogroup';
  return (
    <div className="dq-choices" role={role || 'group'} aria-label={label}>
      {options.map(([val, text], i) => {
        const on = value.has(val);
        return (
          <button
            key={val}
            ref={i === 0 ? firstRef : undefined}
            type="button"
            className="dq-choice"
            {...(radio ? { role: 'radio', 'aria-checked': on } : { 'aria-pressed': on })}
            onClick={() => onPick(group, val)}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}

function DietaryQuestion({ group, value, onPick }) {
  return (
    <fieldset className="dq-q">
      <legend>Anything we need to avoid? (optional)</legend>
      <Choices label="Dietary restrictions" group={group} options={DIETARY} value={value} onPick={onPick} />
      <p className="dq-diet-note">
        Based on general ingredients for each style. Always confirm with your bartender if you have a serious allergy.
      </p>
    </fieldset>
  );
}

function BeerLoader({ large }) {
  return (
    <svg className={`dq-loader ${large ? 'dq-loader-lg' : ''}`} viewBox="0 0 40 56" aria-hidden="true">
      <defs>
        <linearGradient id="dqBeerGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f4f1e8" />
          <stop offset="14%" stopColor="#f4f1e8" />
          <stop offset="14%" stopColor="#ffe066" />
          <stop offset="100%" stopColor="#ffa24c" />
        </linearGradient>
        <clipPath id="dqGlassClip">
          <path d="M7,5 L33,5 L29,49 L11,49 Z" />
        </clipPath>
        <filter id="dqChalkRough" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" />
        </filter>
      </defs>
      <rect className="dq-beer-fill" x="0" y="5" width="40" height="44" fill="url(#dqBeerGrad)" clipPath="url(#dqGlassClip)" />
      <g clipPath="url(#dqGlassClip)" fill="none" stroke="#f4f1e8" strokeWidth="1" opacity="0.8">
        <circle className="dq-bubble" cx="16" cy="46" r="1.6" />
        <circle className="dq-bubble dq-b2" cx="23" cy="46" r="1.2" />
        <circle className="dq-bubble dq-b3" cx="28" cy="46" r="1.8" />
      </g>
      <path className="dq-glass-outline" filter="url(#dqChalkRough)" d="M6,4 L34,4 L30,50 L10,50 Z" />
    </svg>
  );
}

export function Quiz() {
  useTitle('Drink Finder');

  // ---- the menu ----
  const [drinks, setDrinks] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [loadTry, setLoadTry] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    setLoadError('');
    loadMenu(ctrl.signal)
      .then(setDrinks)
      .catch((e) => e.name !== 'AbortError' && setLoadError(e.message));
    return () => ctrl.abort();
  }, [loadTry]);

  // ---- what the visitor has chosen ----
  const [tab, setTab] = useState('quiz');
  const [answers, setAnswers] = useState(emptyAnswers);
  const [simDiet, setSimDiet] = useState(() => new Set());
  const [picked, setPicked] = useState(null);
  const [search, setSearch] = useState('');
  const [had, setHad] = useState(loadHad);

  // ---- what is on screen ----
  const [view, setView] = useState(null); // the full ranked list behind the results
  const [pouring, setPouring] = useState(false);
  const [status, setStatus] = useState('');
  const [liveOff, setLiveOff] = useState(false);
  const [pill, setPill] = useState(false);

  // Latest values for code that runs later (timers), plus bits that must not cause a render.
  const viewRef = useRef(null);
  const searchTimer = useRef(null);
  const pillTimer = useRef(null);
  const droppedAt = useRef(null);
  const forceScroll = useRef(false);
  const pendingScroll = useRef(false);
  const pendingFocus = useRef(false);
  const resultsRef = useRef(null);
  const searchRef = useRef(null);
  const flavorRef = useRef(null);
  const tabRefs = useRef({});
  const [thumb, setThumb] = useState({ left: 0, width: 0, ready: false });
  const buttonMode = useMemo(() => new URLSearchParams(window.location.search).get('mode') === 'button', []);

  useEffect(
    () => () => {
      clearTimeout(searchTimer.current);
      clearTimeout(pillTimer.current);
    },
    [],
  );

  // The yellow thumb under the selected tab. It is placed without animating the first time.
  useLayoutEffect(() => {
    const place = () => {
      const el = tabRefs.current[tab];
      if (el) setThumb((t) => ({ left: el.offsetLeft, width: el.offsetWidth, ready: t.ready }));
    };
    place();
    const raf = requestAnimationFrame(() => setThumb((t) => ({ ...t, ready: true })));
    window.addEventListener('resize', place);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', place);
    };
  }, [tab, drinks]);

  const showView = (v) => {
    viewRef.current = v;
    setView(v);
  };

  // Once results are on screen, changing an answer updates them in place with no
  // overlay and no scroll. Only the first search gets the pour.
  const later = (fn, quiet) => {
    clearTimeout(searchTimer.current);
    if (quiet) {
      searchTimer.current = setTimeout(fn, 250);
      return;
    }
    setPouring(true);
    searchTimer.current = setTimeout(() => {
      setPouring(false);
      fn();
    }, 1100);
  };

  const notifyUpdated = () => {
    setStatus('Your picks were updated.');
    requestAnimationFrame(() => {
      const el = resultsRef.current;
      if (!el) return;
      if (!reduceMotion()) {
        el.classList.remove('dq-flash');
        void el.offsetWidth; // restart the animation
        el.classList.add('dq-flash');
      }
      const r = el.getBoundingClientRect();
      const visible = r.top < window.innerHeight * 0.8 && r.bottom > 0;
      if (!visible) {
        setPill(true);
        clearTimeout(pillTimer.current);
        pillTimer.current = setTimeout(() => setPill(false), 8000);
      }
    });
  };

  const arrive = (nextView, quiet) => {
    // Only scroll on a genuinely fresh appearance. If results were just cleared
    // because an answer dropped below the required threshold, a quick fix inside
    // five seconds should not yank the scroll position.
    const wasEmpty = !viewRef.current;
    const grace = droppedAt.current !== null && Date.now() - droppedAt.current < 5000;
    pendingScroll.current = forceScroll.current || (wasEmpty && !grace);
    forceScroll.current = false;
    droppedAt.current = null;
    showView(nextView);
    if (quiet) notifyUpdated();
  };

  const hidePill = () => {
    setPill(false);
    clearTimeout(pillTimer.current);
  };

  const clearResults = () => {
    clearTimeout(searchTimer.current);
    setPouring(false);
    showView(null);
  };

  // ---- searches ----
  const runQuiz = (a, force) => {
    if (!hasEnoughAnswers(a)) {
      if (viewRef.current) droppedAt.current = Date.now();
      clearResults();
      return;
    }
    const quiet = !force && !!viewRef.current;
    later(() => {
      arrive(
        { kind: 'quiz', all: quizCandidates(drinks, a), cap: 3, heading: "Here's what we'd pour you", answers: a },
        quiet,
      );
    }, quiet);
  };

  const runSimilar = (p, diet) => {
    const quiet = !!viewRef.current;
    later(() => {
      arrive(
        { kind: 'similar', all: similarCandidates(drinks, p, diet), cap: 4, heading: `If you like ${p.name}, try...`, picked: p },
        quiet,
      );
    }, quiet);
  };

  // ---- handlers ----
  const pickAnswer = (group, val) => {
    const next = { ...answers, [group]: new Set(answers[group]) };
    if (group === 'serving') next.serving = new Set([val]);
    else if (next[group].has(val)) next[group].delete(val);
    else next[group].add(val);
    setAnswers(next);
    if (!buttonMode) runQuiz(next);
  };

  const pickSimDiet = (_group, val) => {
    const next = new Set(simDiet);
    if (next.has(val)) next.delete(val);
    else next.add(val);
    setSimDiet(next);
    if (picked) runSimilar(picked, next);
  };

  const switchTab = (id) => {
    if (id === tab) return;
    // Results belong to the tab they were made on, and so does a search still waiting to finish.
    clearResults();
    hidePill();
    setTab(id);
  };

  const pickDrink = (d) => {
    setPicked(d);
    setSearch('');
    runSimilar(d, simDiet);
  };

  const changePick = () => {
    setPicked(null);
    clearResults();
    searchRef.current?.focus();
  };

  const startOver = () => {
    clearResults();
    setAnswers(emptyAnswers());
    setSimDiet(new Set());
    setPicked(null);
    setSearch('');
    droppedAt.current = null;
    hidePill();
    setStatus('Cleared. Pick again to start a new search.');
    window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' });
    (tab === 'similar' ? searchRef.current : flavorRef.current)?.focus({ preventScroll: true });
  };

  // Re-render without the live region reading every card out again.
  const quietly = (fn) => {
    setLiveOff(true);
    fn();
    setTimeout(() => setLiveOff(false), 150);
  };

  const markHad = (d) => {
    const next = new Map(had);
    next.set(d.key, d.name.replace(/\s*\(bottle\)\s*$/i, ''));
    saveHad(next);
    quietly(() => setHad(next));
    setStatus(`${d.name} marked as had. It won't be recommended again.`);
    pendingFocus.current = true;
  };
  const unHad = (key, name) => {
    const next = new Map(had);
    next.delete(key);
    saveHad(next);
    quietly(() => setHad(next));
    setStatus(`${name} can be recommended again.`);
  };
  const clearHad = () => {
    const next = new Map();
    saveHad(next);
    quietly(() => setHad(next));
    setStatus('Your had list was cleared.');
  };

  // ---- what to show ----
  const shown = useMemo(() => {
    if (!view) return null;
    const hadKeys = new Set(had.keys());
    const { list, note } = pickView(view.all, view.cap, hadKeys);
    const real = list.filter((c) => c.score > 0);
    const hiddenByHad = view.all.some((c) => c.score > 0 && hadKeys.has(c.drink.key));
    return { real, note, hiddenByHad };
  }, [view, had]);

  useEffect(() => {
    if (pendingScroll.current && shown && resultsRef.current) {
      pendingScroll.current = false;
      if (reduceMotion()) resultsRef.current.scrollIntoView({ behavior: 'auto', block: 'start' });
      else smoothScrollTo(resultsRef.current, 1200);
    }
    if (pendingFocus.current) {
      pendingFocus.current = false;
      resultsRef.current?.querySelector('.dq-results-heading')?.focus({ preventScroll: true });
    }
  }, [shown]);

  // Hide the "picks updated" pill once the results are close to the middle of the screen.
  useEffect(() => {
    if (!pill) return undefined;
    const onScroll = () => {
      const r = resultsRef.current?.getBoundingClientRect();
      if (r && r.top < window.innerHeight * 0.5 && r.bottom > 0) hidePill();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [pill]);

  const searchMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!drinks || !q) return [];
    // One row per drink: when it is both on draft and in a bottle, or both on the
    // menu and rotated off, show the one that can be had right now.
    const best = new Map();
    drinks
      .filter((d) => d.name.toLowerCase().includes(q))
      .forEach((d) => {
        const prev = best.get(d.key);
        const rank = (x) => (x.archived ? 0 : 2) + (x.serving === 'tap' ? 1 : 0);
        if (!prev || rank(d) > rank(prev)) best.set(d.key, d);
      });
    return [...best.values()].slice(0, 8);
  }, [drinks, search]);

  const anyState =
    ['flavor', 'body', 'abv', 'serving', 'dietary'].some((k) => answers[k].size) ||
    simDiet.size > 0 ||
    !!picked ||
    !!view;
  const ready = hasEnoughAnswers(answers);

  const whyFor = (d) => (view.kind === 'quiz' ? whyForQuiz(d, view.answers) : whyForSimilar(d, view.picked));

  return (
    <div className="dq">
      <h1 className="plank header-plank">
        Drink <span className="amp">Finder</span>
      </h1>
      <p className="dq-sub">
        Answer a few questions, or tell us something you already like. We'll point you to what's on tap or in the
        cooler.
      </p>

      {loadError && (
        <div className="dq-plate" role="alert">
          <p className="error">{loadError}</p>
          <button type="button" className="btn yellow sm" onClick={() => setLoadTry((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}
      {!drinks && !loadError && (
        <div className="dq-plate" role="status">
          <p className="muted">Loading the menu…</p>
        </div>
      )}

      {drinks && (
        <>
          <div className="dq-tabs" role="tablist" aria-label="Choose how to get a recommendation">
            <span
              className="dq-thumb"
              aria-hidden="true"
              style={{ left: thumb.left, width: thumb.width, transition: thumb.ready ? undefined : 'none' }}
            />
            {[
              ['quiz', 'Take the quiz'],
              ['similar', 'I already like something'],
            ].map(([id, text]) => (
              <button
                key={id}
                ref={(el) => {
                  tabRefs.current[id] = el;
                }}
                type="button"
                role="tab"
                id={`dq-tab-${id}`}
                className="dq-tab"
                aria-selected={tab === id}
                aria-controls={`dq-panel-${id}`}
                tabIndex={tab === id ? 0 : -1}
                onClick={() => switchTab(id)}
              >
                {text}
              </button>
            ))}
          </div>

          {anyState && (
            <div className="dq-toolbar">
              <button type="button" className="dq-startover" onClick={startOver}>
                Start over
              </button>
            </div>
          )}

          <div className="dq-panel" id="dq-panel-quiz" role="tabpanel" aria-labelledby="dq-tab-quiz" hidden={tab !== 'quiz'}>
            <fieldset className="dq-q">
              <legend>What sounds good? (pick as many as you like)</legend>
              <Choices label="Flavor preference" group="flavor" options={FLAVORS} value={answers.flavor} onPick={pickAnswer} firstRef={flavorRef} />
            </fieldset>
            <fieldset className="dq-q">
              <legend>How heavy do you want it? (pick as many as you like)</legend>
              <Choices label="Body preference" group="body" options={BODIES} value={answers.body} onPick={pickAnswer} />
            </fieldset>
            <fieldset className="dq-q">
              <legend>How strong? (pick as many as you like)</legend>
              <Choices label="Strength preference" group="abv" options={STRENGTHS} value={answers.abv} onPick={pickAnswer} />
            </fieldset>
            <fieldset className="dq-q">
              <legend>Draft or bottle?</legend>
              <Choices label="Serving preference" role="radiogroup" group="serving" options={SERVINGS} value={answers.serving} onPick={pickAnswer} />
            </fieldset>
            <DietaryQuestion group="dietary" value={answers.dietary} onPick={pickAnswer} />

            {buttonMode && (
              <div className="dq-find">
                <button
                  type="button"
                  className="dq-find-btn"
                  disabled={!ready}
                  aria-describedby="dq-find-hint"
                  onClick={() => {
                    if (!ready) return;
                    forceScroll.current = true;
                    runQuiz(answers, true);
                  }}
                >
                  Find me a beer
                </button>
                <p className="dq-find-hint" id="dq-find-hint">
                  {ready ? 'Ready when you are.' : 'Answer the four questions above to turn this on.'}
                </p>
              </div>
            )}
          </div>

          <div className="dq-panel" id="dq-panel-similar" role="tabpanel" aria-labelledby="dq-tab-similar" hidden={tab !== 'similar'}>
            <div className="dq-q">
              <label className="dq-field-label" htmlFor="dq-search">
                What do you already like?
              </label>
              <div className="dq-search-wrap">
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <circle cx="8.5" cy="8.5" r="6" stroke="#c9c6bb" strokeWidth="1.8" />
                  <line x1="13" y1="13" x2="18" y2="18" stroke="#c9c6bb" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
                <input
                  ref={searchRef}
                  id="dq-search"
                  type="text"
                  className="dq-search"
                  autoComplete="off"
                  aria-describedby="dq-search-hint"
                  placeholder="Start typing a name, like Guinness or Duvel"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <span id="dq-search-hint" className="dq-sr">
                Results will appear in a list below as you type. Select one to continue.
              </span>
              <div className="dq-search-results" role="listbox" aria-label="Matching drinks">
                {searchMatches.map((d) => (
                  <button key={d.id} type="button" className="dq-pick" role="option" aria-selected="false" onClick={() => pickDrink(d)}>
                    <span className="dq-pick-name">
                      {d.name}
                      <span className="dq-pick-brewery">{d.brewery}</span>
                    </span>
                    <span className="dq-pick-meta">
                      {[d.style, d.abv != null ? `${d.abv}%` : 'N/A'].filter(Boolean).join(' · ')}
                      {d.archived ? ' · off the menu' : ''}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div aria-live="polite">
              {picked && (
                <div className="dq-picked">
                  <span>
                    You picked <strong>{picked.name}</strong>
                  </span>
                  <button type="button" aria-label="Change selected drink" onClick={changePick}>
                    Change
                  </button>
                </div>
              )}
            </div>

            <DietaryQuestion group="dietary2" value={simDiet} onPick={pickSimDiet} />
          </div>

          <div ref={resultsRef} className="dq-results" aria-live={liveOff ? 'off' : 'polite'}>
            {shown && (
              <>
                <h2 className="dq-results-heading" tabIndex={-1}>
                  {view.heading}
                </h2>
                {shown.real.length === 0 ? (
                  <div className="dq-empty">
                    {shown.hiddenByHad
                      ? "You've already had everything that matches. Loosen one of your picks, or undo some drinks in the list below."
                      : 'Nothing on hand matches all of that right now. Try loosening one of your picks, or ask a bartender, they know the cooler better than we do.'}
                  </div>
                ) : (
                  <>
                    {shown.note && <p className="dq-note">{shown.note}</p>}
                    {shown.real.map(({ drink: d }) => (
                      <div className="dq-card" key={d.id}>
                        <div className="dq-card-top">
                          <span className="dq-card-name">{d.name}</span>
                          <span className="dq-abv">{d.abv != null ? `${d.abv}%` : 'N/A'}</span>
                        </div>
                        <div className="dq-card-brewery">{d.brewery}</div>
                        <div className="dq-card-meta">
                          {[d.style, countryName(d.cc), d.serving === 'tap' ? 'draft' : 'bottle'].filter(Boolean).join(' · ')}
                        </div>
                        <div className="dq-card-why">{whyFor(d)}</div>
                        <div className="dq-tags">
                          {d.flavorTags.map((t) => (
                            <span className="dq-tag" key={t}>
                              {t}
                            </span>
                          ))}
                        </div>
                        <div className="dq-card-actions">
                          <button
                            type="button"
                            className="dq-had-btn"
                            aria-label={`I've had ${d.name}, don't recommend it again`}
                            onClick={() => markHad(d)}
                          >
                            I've had this
                          </button>
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </>
            )}
          </div>

          {had.size > 0 && (
            <details className="dq-had">
              <summary>Drinks you've marked as had ({had.size})</summary>
              <p className="dq-had-note">
                Saved in this browser only. They won't be recommended again here. Clearing your browser data or
                switching devices resets the list.
              </p>
              <ul className="dq-had-list">
                {[...had].map(([key, name]) => (
                  <li key={key}>
                    <span>{name}</span>
                    <button type="button" className="dq-had-btn" aria-label={`Remove ${name} from your had list`} onClick={() => unHad(key, name)}>
                      Undo
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" className="dq-had-btn" onClick={clearHad}>
                Clear all
              </button>
            </details>
          )}
        </>
      )}

      <div className="dq-sr" role="status" aria-live="polite">
        {status}
      </div>

      {pouring && (
        <div className="dq-overlay">
          <div className="dq-overlay-inner" role="status">
            <BeerLoader large />
            <span className="dq-loading-text">Pouring your picks…</span>
          </div>
        </div>
      )}

      {pill && (
        <button
          type="button"
          className="dq-jump"
          onClick={() => {
            hidePill();
            if (reduceMotion()) resultsRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' });
            else if (resultsRef.current) smoothScrollTo(resultsRef.current, 800);
          }}
        >
          Picks updated ↓
        </button>
      )}
    </div>
  );
}
