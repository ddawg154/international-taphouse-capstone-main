let stageKey = null;
let pastKey = null;
let openRounds = null;

const stage = document.getElementById('stage');
const pastEl = document.getElementById('past');

function renderTaps(s) {
  document.getElementById('taps').innerHTML = s.round_names.map((name, i) => {
    let cls = 'tap';
    if (s.status === 'finished' || (s.status === 'playing' && i < s.current_round)) cls += ' done';
    else if (s.status === 'playing' && i === s.current_round) cls += ' now';
    return `<div class="${cls}" title="${esc(name)}">R${i + 1}</div>`;
  }).join('');
}

function renderStage(s) {
  const key = JSON.stringify([s.status, s.round, s.waiting_on, s.team_count, s.leaderboard[0] && s.leaderboard[0].name]);
  if (key === stageKey) return;
  stageKey = key;

  if (s.status === 'lobby') {
    stage.innerHTML = `
      <div class="plank header-plank">Starting <span class="amp">soon</span></div>
      <div class="plank big center">
        <p style="font-family:var(--font-marker);font-size:28px;margin:6px 0" class="chalk-cyan">Pull up a stool</p>
        <p class="muted" style="margin:0"><span class="chalk-yellow">${s.team_count}</span> team${s.team_count === 1 ? '' : 's'} checked in.
        This page follows along live once the host starts Round 1.</p>
      </div>`;
    return;
  }

  if (s.status === 'finished') {
    const top = s.leaderboard[0];
    stage.innerHTML = `
      <div class="plank header-plank">Final <span class="amp">Standings</span></div>
      <div class="plank big center">
        ${top ? `<p class="muted" style="margin:0">Tonight's winner</p>
        <p style="font-family:var(--font-marker);font-size:36px;margin:6px 0;overflow-wrap:anywhere" class="chalk-yellow">🏆 ${esc(top.name)}</p>
        <p style="font-family:var(--font-marker);font-size:22px;margin:0">${top.score} points</p>` : '<p class="muted">No teams played.</p>'}
        <p class="muted mt" style="margin-bottom:0">Thanks for watching — see you next week!</p>
      </div>`;
    return;
  }

  const r = s.round;
  const total = r.submitted + s.waiting_on.length;
  const progress = `
    <div class="plank big watch-progress">
      <div class="row-gap" style="justify-content:space-between">
        <span style="font-family:var(--font-marker);font-size:20px">Answers in: <span class="chalk-yellow">${r.submitted}</span> / ${total}</span>
        <span class="small muted">${r.index + 1 < s.total_rounds ? `Round ${r.index + 2} unlocks when everyone's in` : 'Final scores post when everyone is in'}</span>
      </div>
      <div class="meter"><span style="width:${total ? Math.round(r.submitted / total * 100) : 0}%"></span></div>
      ${s.waiting_on.length ? `<p class="small muted" style="margin:10px 0 0">Still working:</p>
      <div class="waiting-list">${s.waiting_on.map(n => `<span>${esc(n)}</span>`).join('')}</div>` : ''}
    </div>`;

  const qs = s.show_questions
    ? r.questions.map((q, i) => `
        <div class="plank question watch-q">
          <div class="q-num ${CHALKS[i % 6]}">${i + 1}</div>
          <div class="q-body"><div class="q-text">${esc(q)}</div></div>
        </div>`).join('')
    : `<div class="plank big center">
        <p class="chalk-cyan" style="font-family:var(--font-marker);font-size:24px;margin:0">Listen up!</p>
        <p class="muted small" style="margin:4px 0 0">The host is reading this round's ${r.count} questions out loud.</p>
      </div>`;

  stage.innerHTML = `
    <div class="plank header-plank">Round ${r.index + 1}: <span class="amp">${esc(r.name)}</span></div>
    ${progress}
    ${qs}`;
}

function renderPast(s) {
  const past = s.past.slice().reverse();
  const key = JSON.stringify(past);
  if (key === pastKey) return;
  if (openRounds === null || (pastKey && JSON.parse(pastKey).length !== past.length)) openRounds = new Set(past.length ? [past[0].index] : []);
  pastKey = key;
  if (!past.length) { pastEl.innerHTML = ''; return; }
  pastEl.innerHTML = `<div class="plank header-plank">Past <span class="amp">rounds</span></div>` +
    past.map(r => `
      <details class="plank" data-r="${r.index}" ${openRounds.has(r.index) ? 'open' : ''}>
        <summary><span style="font-family:var(--font-marker)">Round ${r.index + 1}: ${esc(r.name)}</span></summary>
        <div class="mt">
          ${r.items.map((it, i) => `
            <div class="result-row watch-row">
              <span class="q-num-sm ${CHALKS[i % 6]}">${i + 1}</span>
              <div>
                <div class="small muted">${esc(it.q)}</div>
                ${it.answer !== null ? `<div class="ans chalk-green">${esc(it.answer)}</div>` : ''}
                ${r.teams ? `<div class="small muted">${it.right} of ${r.teams} team${r.teams === 1 ? '' : 's'} got it</div>` : ''}
              </div>
            </div>`).join('')}
        </div>
      </details>`).join('');
}

pastEl.addEventListener('toggle', e => {
  const d = e.target;
  if (!d.matches || !d.matches('details[data-r]')) return;
  const i = +d.dataset.r;
  if (d.open) openRounds.add(i); else openRounds.delete(i);
}, true);

let gameId = null;
async function tick() {
  try {
    const s = await (await fetch('/api/watch', {cache: 'no-store'})).json();
    if (gameId && gameId !== s.game_id) { stageKey = null; pastKey = null; openRounds = null; }
    gameId = s.game_id;
    renderTaps(s);
    renderStage(s);
    renderPast(s);
    renderLeaderboard(document.getElementById('lb'), s.leaderboard, {});
  } catch (e) {}
}

tick();
setInterval(tick, window.REFRESH_MS);
