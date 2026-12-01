const _prevScores = {};
const _prevTops = {};

function renderLeaderboard(el, rows, opts) {
  opts = opts || {};
  if (!rows.length) {
    el.innerHTML = '<li class="plank lb-empty">No teams yet — be the first!</li>';
    return;
  }
  el.querySelectorAll('.lb-row').forEach(li => { _prevTops[li.dataset.id] = li.getBoundingClientRect().top; });

  el.innerHTML = rows.map(r => {
    const bumped = _prevScores[r.id] !== undefined && r.score > _prevScores[r.id];
    const cls = ['plank', 'lb-row', r.rank === 1 ? 'first' : '', r.id === opts.me ? 'me' : '', bumped ? 'bump' : ''].join(' ');
    let rounds = '';
    if (opts.tv) {
      rounds = r.rounds.map(s => `<span class="lb-round ${s !== null ? 'has' : ''}">${s === null ? '·' : s}</span>`).join('');
    }
    return `<li class="${cls}" data-id="${esc(r.id)}">
      <span class="lb-rank">${r.rank}</span>
      <span class="lb-name ${chalkFor(r.name)}">${esc(r.name)}</span>
      ${rounds}
      <span class="lb-score">${r.score}${opts.tv ? '' : '<small>pts</small>'}</span>
    </li>`;
  }).join('');

  el.querySelectorAll('.lb-row').forEach(li => {
    const before = _prevTops[li.dataset.id];
    if (before !== undefined) {
      const dy = before - li.getBoundingClientRect().top;
      if (dy) {
        li.style.transition = 'none';
        li.style.transform = `translateY(${dy}px)`;
        requestAnimationFrame(() => requestAnimationFrame(() => {
          li.style.transition = '';
          li.style.transform = '';
        }));
      }
    }
    if (li.classList.contains('bump')) setTimeout(() => li.classList.remove('bump'), 1800);
  });
  rows.forEach(r => { _prevScores[r.id] = r.score; });
}
