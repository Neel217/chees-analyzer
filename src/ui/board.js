// Interactive SVG-arrow / DOM-piece chess board with animated moves,
// best-move arrows, last-move + check highlights and a classification badge.
import { classBadge } from './icons.js';
import { el, svg } from './dom.js';

const FILES = 'abcdefgh';
const PIECE_URL = (code) => `${import.meta.env.BASE_URL}pieces/${code}.svg`;

/** "rnbq.../..." -> Map("e4" -> "wP") */
export function parsePlacement(fen) {
  const map = new Map();
  const rows = fen.split(' ')[0].split('/');
  rows.forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else {
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        map.set(FILES[f] + (8 - r), color + ch.toUpperCase());
        f++;
      }
    }
  });
  return map;
}

export function createBoard(root, { onFlip } = {}) {
  root.classList.add('board');
  root.setAttribute('role', 'img');
  root.setAttribute('aria-label', 'Chess board');

  const squaresLayer = el('div', { class: 'board-squares' });
  const marksLayer = el('div', { class: 'board-marks' });
  const piecesLayer = el('div', { class: 'board-pieces' });
  const badgeLayer = el('div', { class: 'board-badges' });
  const arrowLayer = svg('svg', { class: 'board-arrows', viewBox: '0 0 800 800', 'aria-hidden': 'true' });
  root.append(squaresLayer, marksLayer, piecesLayer, arrowLayer, badgeLayer);

  let orientation = 'white';
  let pieces = new Map(); // square -> { el, code }
  let squareEls = new Map();
  let lastMove = null;
  let checkSquare = null;
  let arrows = [];
  let badge = null;
  let animate = true;

  const coords = (square) => {
    const f = FILES.indexOf(square[0]);
    const r = Number(square[1]) - 1;
    return orientation === 'white' ? { x: f, y: 7 - r } : { x: 7 - f, y: r };
  };
  const place = (node, square) => {
    const { x, y } = coords(square);
    node.style.setProperty('--x', x);
    node.style.setProperty('--y', y);
  };

  // ---- squares ----------------------------------------------------------
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const name = FILES[f] + (r + 1);
      const node = el('div', { class: `sq ${(f + r) % 2 === 0 ? 'dark' : 'light'}`, dataset: { square: name } });
      squareEls.set(name, node);
      squaresLayer.append(node);
    }
  }

  function layoutSquares() {
    for (const [name, node] of squareEls) {
      place(node, name);
      node.replaceChildren();
      const { x, y } = coords(name);
      if (x === 0) node.append(el('span', { class: 'coord coord-rank', text: name[1] }));
      if (y === 7) node.append(el('span', { class: 'coord coord-file', text: name[0] }));
    }
  }

  function paintHighlights() {
    for (const node of squareEls.values()) node.classList.remove('last', 'check');
    if (lastMove) {
      squareEls.get(lastMove.from)?.classList.add('last');
      squareEls.get(lastMove.to)?.classList.add('last');
    }
    if (checkSquare) squareEls.get(checkSquare)?.classList.add('check');
  }

  // ---- pieces -----------------------------------------------------------
  function createPiece(code, square) {
    const node = el('img', { class: 'piece', src: PIECE_URL(code), alt: '', draggable: 'false', dataset: { piece: code } });
    place(node, square);
    piecesLayer.append(node);
    return node;
  }

  function setPosition(fen, { move = null, highlight = null, check = null, animateMove = true } = {}) {
    const target = parsePlacement(fen);
    const next = new Map();
    const leftovers = []; // pieces that must move or vanish

    // 1. keep pieces that are already where they should be
    for (const [sq, code] of target) {
      const cur = pieces.get(sq);
      if (cur && cur.code === code) next.set(sq, cur);
    }
    for (const [sq, cur] of pieces) {
      if (next.get(sq) !== cur) leftovers.push({ sq, ...cur });
    }

    // 2. squares that still need a piece: reuse a leftover of the same kind (animates the move)
    const needed = [...target].filter(([sq]) => !next.has(sq));
    // the piece that actually moved goes first so castling / captures pick the right one
    needed.sort(([a], [b]) => (move && a === move.to ? -1 : move && b === move.to ? 1 : 0));
    for (const [sq, code] of needed) {
      let idx = -1;
      if (animateMove && animate) {
        if (move && sq === move.to) idx = leftovers.findIndex((l) => l.code === code && l.sq === move.from);
        if (idx === -1 && animateMove) idx = leftovers.findIndex((l) => l.code === code && isRookCastle(move, l.sq, sq));
      }
      if (idx !== -1) {
        const [reuse] = leftovers.splice(idx, 1);
        place(reuse.el, sq);
        reuse.el.classList.remove('captured');
        next.set(sq, { el: reuse.el, code });
      } else {
        const node = createPiece(code, sq);
        next.set(sq, { el: node, code });
      }
    }

    // 3. what remains has been captured / replaced
    for (const l of leftovers) {
      if (animate && animateMove) {
        l.el.classList.add('captured');
        setTimeout(() => l.el.remove(), 220);
      } else l.el.remove();
    }
    pieces = next;
    lastMove = highlight;
    checkSquare = check;
    paintHighlights();
  }

  function isRookCastle(move, from, to) {
    if (!move || !move.castle) return false;
    return move.castle.rookFrom === from && move.castle.rookTo === to;
  }

  // ---- arrows -----------------------------------------------------------
  function drawArrows() {
    arrowLayer.replaceChildren();
    for (const a of arrows) {
      const p1 = coords(a.from);
      const p2 = coords(a.to);
      const x1 = p1.x * 100 + 50;
      const y1 = p1.y * 100 + 50;
      const x2 = p2.x * 100 + 50;
      const y2 = p2.y * 100 + 50;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;
      const ux = dx / len;
      const uy = dy / len;
      const width = a.width ?? 17;
      const head = width * 2.3;
      const bx = x2 - ux * head; // base of arrow head
      const by = y2 - uy * head;
      const sx = x1 + ux * 22; // start slightly off the piece centre
      const sy = y1 + uy * 22;
      const nx = -uy;
      const ny = ux;
      const hw = width * 1.45;
      const g = svg('g', { opacity: a.opacity ?? 0.85, fill: a.color, stroke: 'none' });
      g.append(
        svg('polygon', {
          points: [
            [sx + nx * width / 2, sy + ny * width / 2],
            [bx + nx * width / 2, by + ny * width / 2],
            [bx + nx * hw, by + ny * hw],
            [x2 - ux * 4, y2 - uy * 4],
            [bx - nx * hw, by - ny * hw],
            [bx - nx * width / 2, by - ny * width / 2],
            [sx - nx * width / 2, sy - ny * width / 2],
          ]
            .map((p) => p.map((n) => n.toFixed(1)).join(','))
            .join(' '),
        }),
      );
      arrowLayer.append(g);
    }
  }

  // ---- badge ------------------------------------------------------------
  function drawBadge() {
    badgeLayer.replaceChildren();
    if (!badge) return;
    const holder = el('div', { class: 'badge-holder' }, classBadge(badge.cls, { size: 'board' }));
    place(holder, badge.square);
    badgeLayer.append(holder);
  }

  // ---- user input (click-click and drag) ----------------------------------
  /** @type {null | {color: 'w'|'b'|'both', getDests: (sq: string) => string[], isPromotion?: (from: string, to: string) => boolean, onMove: (from: string, to: string, promotion?: string) => boolean | void}} */
  let input = null;
  let selected = null;
  let dests = [];
  let drag = null;
  let hint = null;
  let notes = [];
  let promoEl = null;

  const squareAt = (e) => {
    const r = root.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 8;
    const y = ((e.clientY - r.top) / r.height) * 8;
    if (x < 0 || y < 0 || x >= 8 || y >= 8) return null;
    const col = Math.floor(x);
    const row = Math.floor(y);
    const f = orientation === 'white' ? col : 7 - col;
    const rank = orientation === 'white' ? 7 - row : row;
    return FILES[f] + (rank + 1);
  };
  const allowed = (code) => input && (input.color === 'both' || input.color === code[0]);

  function paintMarks() {
    marksLayer.replaceChildren();
    const add = (cls, square) => {
      const n = el('div', { class: cls });
      place(n, square);
      marksLayer.append(n);
    };
    for (const n of notes) add('mark mark-note', n);
    if (hint) add('mark mark-hint', hint);
    if (selected) add('mark mark-selected', selected);
    for (const d of dests) add(pieces.has(d) ? 'mark mark-capture' : 'mark mark-dot', d);
  }

  function clearSelection() {
    selected = null;
    dests = [];
    paintMarks();
  }

  function select(square) {
    selected = square;
    dests = input.getDests(square) ?? [];
    paintMarks();
  }

  function closePromo() {
    promoEl?.remove();
    promoEl = null;
  }

  function finish(from, to, promotion, draggedEl) {
    closePromo();
    clearSelection();
    const accepted = input?.onMove(from, to, promotion);
    if (accepted === false) {
      const cur = pieces.get(from);
      if (cur) place(cur.el, from); // snap back
    } else if (draggedEl && !pieces.has(from)) {
      /* the controller re-synced the pieces itself */
    }
  }

  function askPromotion(from, to, draggedEl) {
    closePromo();
    const color = pieces.get(from)?.code[0] ?? 'w';
    const { x, y } = coords(to);
    promoEl = el('div', { class: `promo ${y > 3 ? 'up' : 'down'}` });
    promoEl.style.setProperty('--x', x);
    promoEl.style.setProperty('--y', y > 3 ? y - 3 : y);
    for (const t of ['q', 'n', 'r', 'b']) {
      promoEl.append(
        el('button', { type: 'button', class: 'promo-btn', 'aria-label': `Promote to ${t}`, onpointerdown: (e) => { e.stopPropagation(); finish(from, to, t, draggedEl); } },
          el('img', { src: PIECE_URL(color + t.toUpperCase()), alt: '', draggable: 'false' })),
      );
    }
    root.append(promoEl);
  }

  function attempt(from, to, draggedEl = null) {
    if (input.isPromotion?.(from, to)) askPromotion(from, to, draggedEl);
    else finish(from, to, undefined, draggedEl);
  }

  function onDown(e) {
    if (!input || (e.button ?? 0) !== 0) return;
    if (e.target.closest?.('.promo')) return;
    closePromo();
    const sq = squareAt(e);
    if (!sq) return;
    if (selected && dests.includes(sq)) {
      attempt(selected, sq);
      return;
    }
    const p = pieces.get(sq);
    if (p && allowed(p.code)) {
      select(sq);
      drag = { sq, el: p.el, startX: e.clientX, startY: e.clientY, moved: false, id: e.pointerId };
      e.preventDefault();
    } else clearSelection();
  }

  function onMovePtr(e) {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 6) return;
    if (!drag.moved) {
      drag.moved = true;
      root.setPointerCapture?.(drag.id);
      drag.el.classList.add('dragging');
    }
    const r = root.getBoundingClientRect();
    const col = ((e.clientX - r.left) / r.width) * 8 - 0.5;
    const row = ((e.clientY - r.top) / r.height) * 8 - 0.5;
    drag.el.style.setProperty('--x', col);
    drag.el.style.setProperty('--y', row);
  }

  function onUp(e) {
    if (!drag) return;
    const d = drag;
    drag = null;
    try {
      root.releasePointerCapture?.(d.id);
    } catch {
      /* not captured */
    }
    d.el.classList.remove('dragging');
    if (!d.moved) return; // plain click: keep the selection, wait for the destination click
    const target = squareAt(e);
    if (target && target !== d.sq && dests.includes(target)) {
      place(d.el, target);
      attempt(d.sq, target, d.el);
    } else {
      place(d.el, d.sq); // dropped somewhere illegal: snap back
    }
  }

  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointermove', onMovePtr);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  /** Detach listeners and clear the DOM (used when a React component unmounts). */
  function destroy() {
    root.removeEventListener('pointerdown', onDown);
    root.removeEventListener('pointermove', onMovePtr);
    root.removeEventListener('pointerup', onUp);
    root.removeEventListener('pointercancel', onUp);
    root.replaceChildren();
    root.classList.remove('board', 'has-input', 'no-anim');
  }

  // ---- public API -------------------------------------------------------
  layoutSquares();

  return {
    destroy,
    setPosition,
    setOrientation(next) {
      if (next === orientation) return;
      orientation = next;
      layoutSquares();
      for (const [sq, p] of pieces) place(p.el, sq);
      drawArrows();
      drawBadge();
      paintMarks();
      onFlip?.(orientation);
    },
    getOrientation: () => orientation,
    setArrows(list) {
      arrows = list;
      drawArrows();
    },
    setBadge(next) {
      badge = next;
      drawBadge();
    },
    setAnimate(on) {
      animate = on;
      root.classList.toggle('no-anim', !on);
    },
    setAriaLabel(text) {
      root.setAttribute('aria-label', text);
    },
    /** Enable (or with null, disable) moving pieces with the mouse / touch. */
    setInput(cfg) {
      input = cfg;
      drag = null;
      closePromo();
      clearSelection();
      root.classList.toggle('has-input', Boolean(cfg));
    },
    /** Softly highlight squares (strategy lessons: weak pawns, outposts, open files...). */
    setNotes(squares) {
      notes = squares ?? [];
      paintMarks();
    },
    /** Ring a square (e.g. the origin square of the best move as a hint). */
    setHint(square) {
      hint = square;
      paintMarks();
    },
    clearSelection,
    /** Put every piece back on its square (after a rejected drag). */
    resync() {
      for (const [sq, p] of pieces) place(p.el, sq);
    },
  };
}
