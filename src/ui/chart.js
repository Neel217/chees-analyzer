// Evaluation chart: White's win% over the course of the game.
// Click or drag to jump to a move; coloured dots mark the notable moves.
import { CLASS_META } from '../core/classify.js';
import { formatScore } from '../core/winprob.js';
import { el, svg } from './dom.js';

const MARKED = new Set(['brilliant', 'great', 'mistake', 'blunder', 'missed']);
const H = 100;
const PAD = 6;

export function createChart(root, { onSelect } = {}) {
  root.classList.add('chart');
  const tooltip = el('div', { class: 'chart-tooltip', hidden: true, role: 'presentation' });
  const canvas = el('div', { class: 'chart-canvas' });
  root.append(canvas, tooltip);

  let data = { positions: [], moves: [], current: 0, total: 0 };
  let width = 0;
  let hoverPly = null;

  const xOf = (i) => PAD + (data.total <= 1 ? 0 : (i / (data.total - 1)) * (width - PAD * 2));
  const yOf = (win) => PAD + (1 - win / 100) * (H - PAD * 2);

  function render() {
    width = canvas.clientWidth || 600;
    const s = svg('svg', { viewBox: `0 0 ${width} ${H}`, width, height: H, role: 'img', 'aria-label': 'Evaluation chart. Click to jump to a move.' });
    const pts = [];
    for (let i = 0; i < data.total; i++) {
      const p = data.positions[i];
      if (p) pts.push({ i, x: xOf(i), y: yOf(p.winWhite) });
    }

    s.append(svg('rect', { class: 'chart-bg', x: 0, y: 0, width, height: H, rx: 6 }));
    if (pts.length) {
      const line = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' L ');
      const area = `M ${pts[0].x.toFixed(1)},${H} L ${line} L ${pts.at(-1).x.toFixed(1)},${H} Z`;
      s.append(svg('path', { class: 'chart-area', d: area }));
      s.append(svg('path', { class: 'chart-line', d: `M ${line}`, fill: 'none' }));
    }
    s.append(svg('line', { class: 'chart-mid', x1: 0, x2: width, y1: yOf(50), y2: yOf(50) }));

    for (const m of data.moves) {
      if (!m || !MARKED.has(m.cls)) continue;
      const p = data.positions[m.ply];
      if (!p) continue;
      s.append(svg('circle', { class: 'chart-dot', cx: xOf(m.ply).toFixed(1), cy: yOf(p.winWhite).toFixed(1), r: 4, fill: CLASS_META[m.cls].color }));
    }

    if (data.current < data.total) {
      const x = xOf(data.current);
      s.append(svg('line', { class: 'chart-cursor', x1: x, x2: x, y1: 0, y2: H }));
      const p = data.positions[data.current];
      if (p) s.append(svg('circle', { class: 'chart-current', cx: x, cy: yOf(p.winWhite), r: 5 }));
    }
    if (hoverPly != null && hoverPly !== data.current) {
      const x = xOf(hoverPly);
      s.append(svg('line', { class: 'chart-hover', x1: x, x2: x, y1: 0, y2: H }));
    }
    canvas.replaceChildren(s);
  }

  function plyFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    const ratio = (e.clientX - rect.left - PAD) / Math.max(1, rect.width - PAD * 2);
    return Math.min(data.total - 1, Math.max(0, Math.round(ratio * (data.total - 1))));
  }

  let dragging = false;
  canvas.addEventListener('pointerdown', (e) => {
    if (data.total < 2) return;
    dragging = true;
    canvas.setPointerCapture(e.pointerId);
    onSelect?.(plyFromEvent(e));
  });
  canvas.addEventListener('pointermove', (e) => {
    if (data.total < 2) return;
    const ply = plyFromEvent(e);
    if (dragging) onSelect?.(ply);
    if (ply !== hoverPly) {
      hoverPly = ply;
      showTooltip(ply, e);
      render();
    }
  });
  canvas.addEventListener('pointerup', () => (dragging = false));
  canvas.addEventListener('pointerleave', () => {
    dragging = false;
    hoverPly = null;
    tooltip.hidden = true;
    render();
  });

  function showTooltip(ply, e) {
    const pos = data.positions[ply];
    if (!pos) {
      tooltip.hidden = true;
      return;
    }
    const move = ply > 0 ? data.moves[ply - 1] : null;
    const label = ply === 0 ? 'Start' : `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '...'} ${move?.san ?? ''}`;
    tooltip.textContent = `${label}  ${formatScore(pos.scoreWhite)}`;
    tooltip.hidden = false;
    const rect = root.getBoundingClientRect();
    const left = Math.min(rect.width - tooltip.offsetWidth - 4, Math.max(4, e.clientX - rect.left - tooltip.offsetWidth / 2));
    tooltip.style.setProperty('--left', `${left}px`);
  }

  new ResizeObserver(() => render()).observe(canvas);

  return {
    update(next) {
      data = { ...data, ...next };
      render();
    },
  };
}
