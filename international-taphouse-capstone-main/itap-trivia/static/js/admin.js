let S = null;
let viewRound = null;
let lastScoresKey = '';
let lastAnswersKey = '';

async function act(action, body) {
  try {
    const res = await fetch(`/api/admin/${action}`, {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(body || {}),
    });
    if (res.status === 401) { location.href = '/admin/login'; return false; }
    const data = await res.json();
    if (!data.ok) { toast(data.error || 'Something went wrong'); return false; }
    await tick(true);
    return true;
  } catch (e) { toast('Connection problem'); return false; }
}

document.getElementById('btn-start').onclick = () => act('start').then(ok => ok && toast('Round 1 is open!'));
document.getElementById('btn-next').onclick = () => {
  if (S && S.waiting_on.length && !confirm(`Still waiting on: ${S.waiting_on.join(', ')}.\nUnlock the next round anyway? They won't be able to answer this round.`)) return;
  act('next_round');
};
document.getElementById('btn-back').onclick = () => {
  if (confirm('Re-open the previous round? Teams who haven\'t submitted it yet will be able to.')) act('reopen_round');
};
document.getElementById('btn-new').onclick = () => {
  if (confirm('Start a NEW game?\n\nThis clears every team and score and loads the questions currently saved in questions.py.')) {
    act('new_game').then(ok => { if (ok) { viewRound = null; toast('New game ready — questions reloaded'); } });
  }
};

const qToggle = document.getElementById('toggle-questions');
qToggle.addEventListener('change', async () => {
  const want = qToggle.checked;
  qToggle.disabled = true;
  const ok = await act('set_show_questions', {show: want});
  qToggle.disabled = false;
  if (ok) toast(want ? 'Questions are now showing on phones' : 'Questions hidden — read them out loud');
  else qToggle.checked = !want;
});

function renderControls() {
  const n = S.total_rounds;
  let line;
  if (S.status === 'lobby') line = `<span class="pill chalk-cyan">Lobby</span> ${Object.values(S.teams).filter(t => t.active).length} teams checked in`;
  else if (S.status === 'playing') line = `<span class="pill chalk-green">Live</span> Round ${S.current_round + 1} of ${n}: ${esc(S.rounds[S.current_round].name)}`;
  else line = `<span class="pill chalk-yellow">Finished</span> Final scores are up`;
  document.getElementById('status-line').innerHTML = line;
  document.getElementById('waiting-line').innerHTML = S.status === 'playing'
    ? (S.waiting_on.length ? `Waiting on: <span class="chalk-pink">${S.waiting_on.map(esc).join(', ')}</span>` : 'Everyone has submitted.')
    : '';
  document.getElementById('btn-start').classList.toggle('hidden', S.status !== 'lobby');
  document.getElementById('btn-next').classList.toggle('hidden', S.status !== 'playing');
  document.getElementById('btn-back').classList.toggle('hidden', S.status === 'lobby' || (S.status === 'playing' && S.current_round === 0));
  document.getElementById('btn-next').textContent = S.current_round + 1 >= n ? 'Force end game' : 'Force next round';
  if (!qToggle.disabled) qToggle.checked = !!S.show_questions;
  document.getElementById('toggle-questions-hint').textContent = S.show_questions
    ? 'Players can read every question on their phone.'
    : 'Hidden — players only see numbered answer boxes. Read the questions out loud.';
  const qe = document.getElementById('q-error');
  qe.textContent = S.questions_error ? 'questions.py problem: ' + S.questions_error : '';
  qe.classList.toggle('hidden', !S.questions_error);
}

function renderScores() {
  const wrap = document.getElementById('scores');
  if (wrap.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  const key = JSON.stringify([S.leaderboard, S.teams]);
  if (key === lastScoresKey) return;
  lastScoresKey = key;

  const n = S.total_rounds;
  const inactive = Object.entries(S.teams).filter(([, t]) => !t.active);
  if (!S.leaderboard.length && !inactive.length) {
    wrap.innerHTML = '<p class="muted center">No teams yet.</p>';
    return;
  }
  wrap.innerHTML = `<table class="chalk">
    <thead><tr><th>#</th><th>Team</th><th>Code</th>
      ${Array.from({length: n}, (_, i) => `<th class="center">R${i + 1}</th>`).join('')}
      <th class="center">Adj</th><th class="center">Total</th><th>Change score</th><th></th></tr></thead>
    <tbody>
    ${S.leaderboard.map(r => `
      <tr data-id="${esc(r.id)}">
        <td class="num">${r.rank}</td>
        <td><span class="tm-name ${chalkFor(r.name)}">${esc(r.name)}</span></td>
        <td class="num muted">${esc(S.teams[r.id].code)}</td>
        ${r.rounds.map(s => `<td class="num">${s === null ? '<span class="muted">·</span>' : s}</td>`).join('')}
        <td class="num ${r.adjustment ? 'chalk-yellow' : 'muted'}">${r.adjustment > 0 ? '+' : ''}${r.adjustment}</td>
        <td class="num chalk-yellow" style="font-size:22px">${r.score}</td>
        <td><div class="row-gap" style="flex-wrap:nowrap">
          <button class="btn sm" data-act="minus">−1</button>
          <button class="btn sm" data-act="plus">+1</button>
          <input type="number" value="${r.score}" data-act="input">
          <button class="btn sm yellow" data-act="set">Set</button>
        </div></td>
        <td><div class="row-gap" style="flex-wrap:nowrap">
          <button class="btn sm" data-act="rename">Rename</button>
          <button class="btn sm pink" data-act="remove">Remove</button>
        </div></td>
      </tr>`).join('')}
    ${inactive.map(([id, t]) => `
      <tr class="inactive" data-id="${esc(id)}">
        <td></td><td><span class="tm-name">${esc(t.name)}</span> <span class="small muted">(removed)</span></td>
        <td class="num muted">${esc(t.code)}</td><td colspan="${n + 3}"></td>
        <td><button class="btn sm green" data-act="restore">Restore</button></td>
      </tr>`).join('')}
    </tbody></table>`;
}

document.getElementById('scores').addEventListener('click', e => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const tr = btn.closest('tr'); const id = tr.dataset.id;
  const name = S.teams[id].name;
  switch (btn.dataset.act) {
    case 'plus': act('adjust', {team_id: id, delta: 1}); break;
    case 'minus': act('adjust', {team_id: id, delta: -1}); break;
    case 'set': {
      const v = tr.querySelector('input[data-act=input]').value;
      document.activeElement.blur();
      act('set_score', {team_id: id, score: v}).then(ok => ok && toast(`${name} set to ${v}`));
      break;
    }
    case 'rename': {
      const nn = prompt(`Rename "${name}" to:`, name);
      if (nn && nn.trim()) act('rename_team', {team_id: id, name: nn});
      break;
    }
    case 'remove':
      if (confirm(`Remove "${name}"? Their scores are kept and you can restore them. Rounds will no longer wait for them.`)) act('remove_team', {team_id: id});
      break;
    case 'restore': act('restore_team', {team_id: id}); break;
  }
});
document.getElementById('scores').addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches('input[data-act=input]')) {
    e.preventDefault();
    e.target.closest('tr').querySelector('button[data-act=set]').click();
  }
});

function renderAnswers() {
  const n = S.total_rounds;
  if (viewRound === null || viewRound >= n) viewRound = S.status === 'playing' ? S.current_round : 0;
  const key = JSON.stringify([viewRound, S.rounds[viewRound], S.teams, S.current_round, S.status]);
  if (key === lastAnswersKey) return;
  lastAnswersKey = key;

  document.getElementById('round-tabs').innerHTML = S.rounds.map((r, i) =>
    `<button class="btn sm ${i === viewRound ? 'on' : ''}" data-r="${i}">R${i + 1}: ${esc(r.name)}${S.status === 'playing' && i === S.current_round ? ' •' : ''}</button>`).join('');

  const rnd = S.rounds[viewRound];
  const teamIds = Object.keys(S.teams).filter(id => S.teams[id].active || rnd.submissions[id]);
  document.getElementById('answers').innerHTML = `<table class="chalk">
    <thead><tr><th>Team</th>
      ${rnd.questions.map((q, i) => `<th><div class="q-head">${i + 1}. ${esc(q.q)}<br><b>${q.answers.map(esc).join(' / ')}</b></div></th>`).join('')}
      <th class="center">Pts</th></tr></thead>
    <tbody>
    ${teamIds.length ? teamIds.map(id => {
      const sub = rnd.submissions[id];
      const pts = sub ? sub.filter(a => a.correct).length : null;
      return `<tr>
        <td><span class="tm-name ${chalkFor(S.teams[id].name)}">${esc(S.teams[id].name)}</span></td>
        ${rnd.questions.map((q, qi) => {
          if (!sub) return `<td><span class="cell-ans none">—</span></td>`;
          const a = sub[qi];
          return `<td><div class="cell-ans ${a.correct ? 'ok' : 'no'} ${a.overridden ? 'ovr' : ''}" data-team="${esc(id)}" data-q="${qi}"
            title="Click to mark ${a.correct ? 'WRONG' : 'RIGHT'}">${a.correct ? '✓' : '✗'} ${a.text ? esc(a.text) : '<i>(blank)</i>'}</div></td>`;
        }).join('')}
        <td class="num chalk-yellow">${pts === null ? '<span class="muted small">not in</span>' : pts}</td>
      </tr>`;
    }).join('') : `<tr><td colspan="${rnd.questions.length + 2}" class="muted center">No teams yet.</td></tr>`}
    </tbody></table>
    <p class="small muted" style="margin:10px 0 0">✎ = changed by you. Click again to undo.</p>`;
}

document.getElementById('round-tabs').addEventListener('click', e => {
  const b = e.target.closest('button[data-r]');
  if (!b) return;
  viewRound = +b.dataset.r; lastAnswersKey = ''; renderAnswers();
});
document.getElementById('answers').addEventListener('click', e => {
  const c = e.target.closest('.cell-ans[data-team]');
  if (!c) return;
  act('toggle_answer', {round: viewRound, team_id: c.dataset.team, question: +c.dataset.q});
});

let lastRound = null;
async function tick(force) {
  try {
    const res = await fetch('/api/admin/state', {cache: 'no-store'});
    if (res.status === 401) { location.href = '/admin/login'; return; }
    S = await res.json();
    if (lastRound !== null && S.current_round !== lastRound && viewRound === lastRound) viewRound = S.current_round;
    lastRound = S.current_round;
    if (force) { lastScoresKey = ''; lastAnswersKey = ''; }
    renderControls(); renderScores(); renderAnswers();
  } catch (e) {}
}
tick();
setInterval(tick, window.REFRESH_MS);
