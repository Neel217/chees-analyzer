// Vertical evaluation bar. The white share of the bar equals White's win%.
import { el } from './dom.js';
import { formatScore } from '../core/winprob.js';

export function createEvalBar(root) {
  root.classList.add('evalbar');
  root.setAttribute('role', 'meter');
  root.setAttribute('aria-label', 'Evaluation');
  root.setAttribute('aria-valuemin', '0');
  root.setAttribute('aria-valuemax', '100');
  const white = el('div', { class: 'evalbar-white' });
  const labelTop = el('span', { class: 'evalbar-label top' });
  const labelBottom = el('span', { class: 'evalbar-label bottom' });
  const mid = el('div', { class: 'evalbar-mid' });
  root.append(white, mid, labelTop, labelBottom);

  let orientation = 'white';

  function set({ winWhite = 50, score = null, pending = false } = {}) {
    const pct = Math.min(100, Math.max(0, winWhite));
    root.style.setProperty('--white', `${pct}%`);
    root.classList.toggle('pending', pending);
    const text = pending || !score ? '' : formatScore(score).replace(/^\+/, '');
    const whiteAhead = pct >= 50;
    // Put the number on the side that is ahead (always at the end of the winning colour's region).
    const whiteAtBottom = orientation === 'white';
    const winnerAtBottom = whiteAhead === whiteAtBottom;
    labelBottom.textContent = winnerAtBottom ? text : '';
    labelTop.textContent = winnerAtBottom ? '' : text;
    labelBottom.classList.toggle('on-white', whiteAhead);
    labelTop.classList.toggle('on-white', whiteAhead);
    labelBottom.classList.toggle('on-black', !whiteAhead);
    labelTop.classList.toggle('on-black', !whiteAhead);
    root.setAttribute('aria-valuenow', pct.toFixed(0));
    root.setAttribute('aria-valuetext', pending ? 'Not analysed yet' : `White ${pct.toFixed(0)}% to win, evaluation ${text || 'equal'}`);
  }

  return {
    set,
    setOrientation(o) {
      orientation = o;
      root.classList.toggle('flipped', o === 'black');
    },
  };
}
