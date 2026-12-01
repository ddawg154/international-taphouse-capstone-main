let gameId = null;
let shownKey = null;
let resultsKey = null;
let submitting = false;

const stage = document.getElementById('stage');

function draftKey(round) { return `itap-draft-${gameId}-${round}`; }
function saveDraft(round) {
  try {
    const vals = [...stage.querySelectorAll('input[data-q]')].map(i => i.value);
    localStorage.setItem(draftKey(round), JSON.stringify(vals));
  } catch (e) {}
}
function loadDraft(round) {
  try { return JSON.parse(localStorage.getItem(draftKey(round)) || '[]'); } catch (e) { return []; }
}

function renderTaps(s) {
  document.getElementById('taps').innerHTML = s.round_names.map((name, i) => {
    let cls = 'tap';
    if (s.status === 'finished' || (s.status === 'playing' && i < s.current_round)) cls += ' done';
    else if (s.status === 'playing' && i === s.current_round) cls += ' now';
    return `<div class="${cls}" title="${esc(name)}">R${i + 1}</div>`;
  }).join('');
}

function renderStage(s) {
  let key;
  if (s.status === 'lobby') key = 'lobby';
  else if (s.status === 'finished') key = 'finished';
  else key = `r${s.round.index}-${s.round.submitted ? 'done' : 'open'}-${s.show_questions ? 'q' : 'noq'}`;

  if (key === shownKey && !key.endsWith('done') && key !== 'lobby' && key !== 'finished') return;
  shownKey = key;

  if (s.status === 'lobby') {
    stage.innerHTML = `
      <div class="plank header-plank">Hang <span class="amp">tight</span></div>
      <div class="plank big center">
        <p style="font-family:var(--font-marker);font-size:28px;margin:6px 0" class="chalk-cyan">You're in!</p>
        <p class="muted">Round 1 opens when the host starts the game.<br>
        <span class="chalk-yellow">${s.team_count}</span> team${s.team_count === 1 ? '' : 's'} checked in so far.</p>
      </div>`;
    return;
  }

  if (s.status === 'finished') {
    const me = s.leaderboard.find(r => r.id === s.me.id);
    const place = me ? me.rank : '–';
    const suffix = n => (n % 100 >= 11 && n % 100 <= 13) ? 'th' : ({1: 'st', 2: 'nd', 3: 'rd'}[n % 10] || 'th');
    stage.innerHTML = `
      <div class="plank header-plank">Last <span class="amp">Call</span></div>
      <div class="plank big center">
        <p class="muted" style="margin:0">That's a wrap! Your team finished</p>
        <p style="font-family:var(--font-head);font-weight:700;font-size:64px;margin:4px 0" class="chalk-yellow">${place}${typeof place === 'number' ? suffix(place) : ''}</p>
        <p style="font-family:var(--font-marker);font-size:24px;margin:0">${me ? me.score : 0} points</p>
        <p class="muted mt">Thanks for playing — see you next week!</p>
      </div>`;
    return;
  }

  const r = s.round;
  if (r.submitted) {
    stage.innerHTML = `
      <div class="plank header-plank">Round ${r.index + 1}: <span class="amp">${esc(r.name)}</span></div>
      <div class="plank big center">
        <p style="font-family:var(--font-marker);font-size:28px;margin:4px 0" class="chalk-green">Answers locked in ✓</p>
        <p class="muted" style="margin:6px 0">${r.index + 1 < s.total_rounds ? `Round ${r.index + 2} unlocks` : 'Final scores post'} when every team turns theirs in.</p>
        ${s.waiting_on.length ? `<p class="small muted" style="margin:12px 0 0">Still waiting on:</p>
        <div class="waiting-list" style="justify-content:center">${s.waiting_on.map(n => `<span>${esc(n)}</span>`).join('')}</div>` : ''}
      </div>`;
    return;
  }

  const oldForm = document.getElementById('round-form');
  const typed = oldForm && +oldForm.dataset.round === r.index
    ? [...oldForm.querySelectorAll('input[data-q]')].map(i => i.value) : [];
  const draft = typed.length ? typed : loadDraft(r.index);
  const focused = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.q : undefined;
  const showQ = s.show_questions;
  stage.innerHTML = `
    <div class="plank header-plank">Round ${r.index + 1}: <span class="amp">${esc(r.name)}</span></div>
    ${showQ ? '' : `<div class="plank big center listen">
      <p class="chalk-cyan" style="font-family:var(--font-marker);font-size:24px;margin:0">Listen up!</p>
      <p class="muted small" style="margin:4px 0 0">The host is reading the questions out loud. Write each answer next to its number.</p>
    </div>`}
    <form id="round-form" data-round="${r.index}" autocomplete="off">
      ${r.questions.map((q, i) => `
        <div class="plank question ${showQ ? '' : 'no-q'}">
          <div class="q-num ${CHALKS[i % 6]}">${i + 1}</div>
          <div class="q-body">
            ${showQ ? `<label class="q-text" for="ans-${i}">${esc(q)}</label>` : ''}
            <input id="ans-${i}" type="text" data-q="${i}" maxlength="120"
              placeholder="${showQ ? 'Your answer' : `Answer #${i + 1}`}" value="${esc(draft[i] || '')}"
              aria-label="Answer for question ${i + 1}"
              autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next">
          </div>
        </div>`).join('')}
      <div class="plank big">
        <p class="small muted" style="margin:0 0 10px">One shot per round — double-check before you turn it in. Close spelling counts.</p>
        <button class="btn yellow block" type="submit">Turn in Round ${r.index + 1}</button>
      </div>
    </form>`;

  const form = document.getElementById('round-form');
  if (focused !== undefined) {
    const el = form.querySelector(`input[data-q="${focused}"]`);
    if (el) el.focus({preventScroll: true});
  }
  form.addEventListener('input', () => saveDraft(r.index));
  form.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target.matches('input[data-q]')) return;
    e.preventDefault();
    const next = form.querySelector(`input[data-q="${+e.target.dataset.q + 1}"]`);
    if (next) next.focus(); else form.querySelector('button[type=submit]').focus();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submitting) return;
    const answers = [...form.querySelectorAll('input[data-q]')].map(i => i.value);
    const blanks = answers.filter(a => !a.trim()).length;
    if (blanks && !confirm(`You left ${blanks} blank. Turn in anyway?`)) return;
    submitting = true;
    form.querySelector('button[type=submit]').disabled = true;
    try {
      const res = await fetch('/api/submit', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({round: r.index, answers}),
      });
      const data = await res.json();
      if (!data.ok) toast(data.error || 'Could not submit');
      else { toast('Answers in! 🍻'); try { localStorage.removeItem(draftKey(r.index)); } catch (e) {} }
    } catch (err) {
      toast('Connection hiccup — try again');
    }
    submitting = false;
    shownKey = null;
    tick();
  });
}

function renderResults(s) {
  const results = (s.results || []).slice().reverse();
  const key = JSON.stringify(results);
  if (key === resultsKey) return;
  resultsKey = key;
  const el = document.getElementById('results');
  if (!results.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="plank header-plank">How you <span class="amp">did</span></div>` +
    results.map((r, idx) => `
      <details class="plank" ${idx === 0 ? 'open' : ''}>
        <summary><span style="font-family:var(--font-marker)">Round ${r.index + 1}: ${esc(r.name)}</span>
          <span class="chalk-yellow" style="float:right;font-family:var(--font-marker)">${r.score}/${r.items.length}</span></summary>
        <div class="mt">
          ${r.items.map(it => `
            <div class="result-row">
              <span class="mark ${it.correct ? 'ok' : 'no'}">${it.correct ? '✓' : '✗'}</span>
              <div>
                <div class="small muted">${esc(it.q)}</div>
                <div class="ans">${it.given ? esc(it.given) : '<span class="muted">(blank)</span>'}
                ${!it.correct && it.answer ? `<span class="small chalk-green"> → ${esc(it.answer)}</span>` : ''}</div>
              </div>
            </div>`).join('')}
        </div>
      </details>`).join('');
}

async function tick() {
  try {
    const res = await fetch('/api/state', {cache: 'no-store'});
    const s = await res.json();
    if (!s.me) { location.href = '/'; return; }
    if (gameId && gameId !== s.game_id) { location.href = '/'; return; }
    gameId = s.game_id;
    renderTaps(s);
    renderStage(s);
    renderResults(s);
    renderLeaderboard(document.getElementById('lb'), s.leaderboard, {me: s.me.id});
  } catch (e) {}
}

tick();
setInterval(tick, window.REFRESH_MS);
