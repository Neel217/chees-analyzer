// Positional / strategic read of a position: pawn structure, open files, outposts, bishop pair, development,
// king shelter, space and material - explained in plain English for either side.
import { Chess } from 'chess.js';
import { gamePhase } from './patterns.js';
import { kingSafety, materialDiff, other, PIECE_NAME } from './tactics.js';

const FILES = 'abcdefgh';
const COLOR_NAME = { w: 'White', b: 'Black' };

function pawnMap(chess) {
  const pawns = { w: [], b: [] };
  for (const row of chess.board()) {
    for (const cell of row) if (cell && cell.type === 'p') pawns[cell.color].push({ file: FILES.indexOf(cell.square[0]), rank: Number(cell.square[1]), square: cell.square });
  }
  return pawns;
}

/** Pawn-structure facts for one side. Ranks are real board ranks (1-8). */
export function pawnStructure(chess, color) {
  const { w, b } = pawnMap(chess);
  const mine = color === 'w' ? w : b;
  const theirs = color === 'w' ? b : w;
  const isolated = [];
  const doubled = [];
  const passed = [];
  const byFile = new Map();
  for (const p of mine) byFile.set(p.file, [...(byFile.get(p.file) ?? []), p]);
  for (const p of mine) {
    const neighbours = (byFile.get(p.file - 1)?.length ?? 0) + (byFile.get(p.file + 1)?.length ?? 0);
    if (!neighbours) isolated.push(p.square);
    const ahead = (r) => (color === 'w' ? r > p.rank : r < p.rank);
    if (!theirs.some((q) => Math.abs(q.file - p.file) <= 1 && ahead(q.rank))) passed.push(p.square);
  }
  for (const [file, list] of byFile) if (list.length > 1) doubled.push({ file: FILES[file], squares: list.map((p) => p.square) });
  const islands = [...byFile.keys()].sort((x, y) => x - y).reduce((n, f, i, arr) => n + (i === 0 || f - arr[i - 1] > 1 ? 1 : 0), 0);
  return { isolated, doubled, passed, islands, count: mine.length };
}

/** Files without pawns of one or both colours. */
export function fileStatus(chess) {
  const { w, b } = pawnMap(chess);
  const out = [];
  for (let f = 0; f < 8; f++) {
    const hasW = w.some((p) => p.file === f);
    const hasB = b.some((p) => p.file === f);
    out.push({ file: FILES[f], open: !hasW && !hasB, semiOpen: { w: !hasW && hasB, b: !hasB && hasW } });
  }
  return out;
}

/** Knights on the enemy half, supported by a pawn, that no enemy pawn can ever challenge. */
export function findOutposts(chess, color) {
  const { w, b } = pawnMap(chess);
  const mine = color === 'w' ? w : b;
  const theirs = color === 'w' ? b : w;
  const out = [];
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== color || cell.type !== 'n') continue;
      const file = FILES.indexOf(cell.square[0]);
      const rank = Number(cell.square[1]);
      const relative = color === 'w' ? rank : 9 - rank;
      if (relative < 5 || relative > 6) continue;
      const supported = mine.some((p) => Math.abs(p.file - file) === 1 && (color === 'w' ? p.rank === rank - 1 : p.rank === rank + 1));
      const challengeable = theirs.some((p) => Math.abs(p.file - file) === 1 && (color === 'w' ? p.rank > rank : p.rank < rank));
      if (supported && !challengeable) out.push(cell.square);
    }
  }
  return out;
}

const HOME = { w: { n: ['b1', 'g1'], b: ['c1', 'f1'] }, b: { n: ['b8', 'g8'], b: ['c8', 'f8'] } };

function undeveloped(chess, color) {
  const squares = [];
  for (const [type, list] of Object.entries(HOME[color])) {
    for (const sq of list) {
      const p = chess.get(sq);
      if (p && p.color === color && p.type === type) squares.push(sq);
    }
  }
  return squares;
}

function count(chess, color, type) {
  let n = 0;
  for (const row of chess.board()) for (const c of row) if (c && c.color === color && c.type === type) n++;
  return n;
}

/**
 * @param {string} fen
 * @returns {{phase: string, insights: {side: 'w'|'b'|null, kind: string, tone: 'good'|'bad'|'info', title: string, text: string, squares: string[], weight: number}[]}}
 */
export function analyzeStrategy(fen) {
  const chess = new Chess(fen);
  const phase = gamePhase(fen);
  const insights = [];
  const add = (side, kind, tone, title, text, squares = [], weight = 50) => insights.push({ side, kind, tone, title, text, squares, weight });
  const files = fileStatus(chess);

  for (const color of ['w', 'b']) {
    const name = COLOR_NAME[color];
    const opp = other(color);
    const ps = pawnStructure(chess, color);

    if (ps.isolated.length) {
      add(color, 'isolated', 'bad', 'Isolated pawn', `${name} has an isolated pawn on ${ps.isolated.join(', ')} - no neighbouring pawns can defend it, so pieces must guard it (a long-term weakness, though it gives open lines for pieces).`, ps.isolated, 62);
    }
    for (const d of ps.doubled) {
      add(color, 'doubled', 'bad', 'Doubled pawns', `${name} has doubled pawns on the ${d.file}-file (${d.squares.join(' and ')}) - they are hard to defend and cannot protect each other.`, d.squares, 58);
    }
    if (ps.passed.length) {
      add(color, 'passed', 'good', 'Passed pawn', `${name} has a passed pawn on ${ps.passed.join(', ')} - no enemy pawn can stop it, so it ties down the opponent's pieces and gets stronger as pieces come off.`, ps.passed, phase === 'endgame' ? 85 : 66);
    }
    if (ps.islands >= 3) add(color, 'islands', 'bad', 'Pawn islands', `${name}'s pawns are split into ${ps.islands} islands - more islands mean more weak points to defend.`, [], 40);

    const outposts = findOutposts(chess, color);
    if (outposts.length) add(color, 'outpost', 'good', 'Knight outpost', `${name}'s knight on ${outposts.join(', ')} is an outpost: supported by a pawn and impossible to kick away with a pawn. Keep it there!`, outposts, 68);

    if (count(chess, color, 'b') >= 2 && count(chess, opp, 'b') < 2) {
      add(color, 'bishop-pair', 'good', 'Bishop pair', `${name} has the bishop pair against fewer bishops - two bishops cover both colours of squares and are strongest in open positions.`, [], 52);
    }

    // rooks on (semi-)open files
    for (const row of chess.board()) {
      for (const cell of row) {
        if (!cell || cell.color !== color || (cell.type !== 'r' && cell.type !== 'q')) continue;
        const f = files[FILES.indexOf(cell.square[0])];
        if (cell.type === 'r' && f.open) add(color, 'open-file', 'good', 'Rook on an open file', `${name}'s rook on ${cell.square} controls the open ${f.file}-file - open files are highways for rooks into the enemy position.`, [cell.square], 60);
        else if (cell.type === 'r' && f.semiOpen[color]) add(color, 'semi-open', 'good', 'Rook on a semi-open file', `${name}'s rook on ${cell.square} presses on the semi-open ${f.file}-file against an enemy pawn.`, [cell.square], 48);
      }
    }

    // development & king
    if (phase === 'opening') {
      const und = undeveloped(chess, color);
      if (und.length >= 3) add(color, 'development', 'bad', 'Behind in development', `${name} still has ${und.length} minor pieces at home (${und.join(', ')}) - bring them out before launching an attack.`, und, 64);
    }
    const ks = kingSafety(chess, color);
    if (phase !== 'endgame') {
      if (ks.centre && !ks.castled && !(color === 'w' ? /[KQ]/ : /[kq]/).test(fen.split(' ')[2])) add(color, 'king-centre', 'bad', 'King in the centre', `${name}'s king is still in the middle and can no longer castle - it is exposed once files open.`, [ks.square], 70);
      else if (ks.castled && ks.shield <= 1) add(color, 'king-shield', 'bad', 'Thin pawn shield', `${name}'s castled king has only ${ks.shield} shielding pawn${ks.shield === 1 ? '' : 's'} - the king is draughty, so watch for attacks on that side.`, [ks.square], 66);
      else if (ks.castled && ks.shield >= 3) add(color, 'king-safe', 'good', 'Safe king', `${name}'s king is tucked behind a solid pawn shield.`, [ks.square], 35);
    } else {
      const f = FILES.indexOf(ks.square[0]);
      const r = Number(ks.square[1]) - 1;
      const dist = Math.max(Math.abs(f - 3.5), Math.abs(r - 3.5));
      if (dist <= 1.5) add(color, 'active-king', 'good', 'Active king', `${name}'s king is near the centre - in the endgame the king is a strong fighting piece.`, [ks.square], 55);
      else if (dist >= 3) add(color, 'passive-king', 'bad', 'Passive king', `${name}'s king is far from the centre - in an endgame it should hurry toward the action.`, [ks.square], 50);
    }
  }

  // space (pawns beyond the 4th rank)
  const { w, b } = pawnMap(chess);
  const spaceW = w.filter((p) => p.rank >= 5).length;
  const spaceB = b.filter((p) => p.rank <= 4).length;
  if (phase !== 'endgame' && Math.abs(spaceW - spaceB) >= 2) {
    const side = spaceW > spaceB ? 'w' : 'b';
    add(side, 'space', 'good', 'Space advantage', `${COLOR_NAME[side]} has more space - pawns advanced beyond the middle of the board restrict the opponent's pieces. The cramped side should trade pieces.`, [], 45);
  }

  // material
  const diff = materialDiff(chess, 'w');
  if (Math.abs(diff) >= 1) {
    const side = diff > 0 ? 'w' : 'b';
    add(side, 'material', 'good', 'Material', `${COLOR_NAME[side]} is up ${Math.abs(diff)} point${Math.abs(diff) === 1 ? '' : 's'} of material - ${Math.abs(diff) >= 3 ? 'trade pieces to convert the advantage' : 'a small edge, keep the position safe'}.`, [], Math.abs(diff) >= 3 ? 90 : 55);
  } else {
    const kinds = ['q', 'r', 'b', 'n'].map((t) => [t, count(chess, 'w', t) - count(chess, 'b', t)]).filter(([, d]) => d !== 0);
    if (kinds.length) {
      const [t, d] = kinds[0];
      add(d > 0 ? 'w' : 'b', 'imbalance', 'info', 'Material imbalance', `Material is level, but ${COLOR_NAME[d > 0 ? 'w' : 'b']} has ${Math.abs(d)} extra ${PIECE_NAME[t]}${Math.abs(d) > 1 ? 's' : ''} - the imbalance defines the plans for both sides.`, [], 30);
    }
  }

  insights.sort((a, b2) => b2.weight - a.weight);
  return { phase, insights };
}
