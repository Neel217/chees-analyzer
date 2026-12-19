// Verifies the learning content: every opening line / trap replays legally, strategy examples are valid positions,
// and every tactics puzzle's solution is legal AND agrees with Stockfish (skip the engine part with --no-engine).
import { Chess } from 'chess.js';
import { OPENINGS } from '../src/data/repertoire.js';
import { STRATEGY } from '../src/data/strategy.js';
import { TACTICS } from '../src/data/tactics.js';
import { analyzePosition } from '../src/core/analyze.js';
import { winForColor } from '../src/core/classify.js';
import { startNodeEngine } from './lib/node-engine.mjs';

const useEngine = !process.argv.includes('--no-engine');
let failed = 0;
const fail = (msg) => {
  failed++;
  console.error('FAIL', msg);
};
const SQUARE = /^[a-h][1-8]$/;

for (const o of OPENINGS) {
  for (const [label, line] of [['line', o.moves], ...o.traps.map((t) => [`trap "${t.name}"`, t.moves])]) {
    const c = new Chess();
    try {
      for (const san of line.split(' ')) c.move(san);
    } catch (e) {
      fail(`${o.id} ${label}: ${e.message}`);
    }
  }
  const plies = o.moves.split(' ').length;
  for (const ply of Object.keys(o.notes)) if (Number(ply) < 1 || Number(ply) > plies) fail(`${o.id}: note at ply ${ply} is outside the line (${plies} plies)`);
}

for (const s of STRATEGY) {
  if (!s.example) continue;
  try {
    new Chess(s.example.fen);
  } catch (e) {
    fail(`strategy ${s.id}: invalid FEN (${e.message})`);
  }
  for (const sq of [...s.example.marks, ...s.example.arrows.flat()]) if (!SQUARE.test(sq)) fail(`strategy ${s.id}: bad square ${sq}`);
}

const engine = useEngine ? await startNodeEngine({ multiPv: 3 }) : null;
for (const t of TACTICS) {
  for (const p of t.puzzles) {
    const c = new Chess();
    try {
      c.load(p.fen);
      for (const uci of p.solution) c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch (e) {
      fail(`${t.id}/${p.id}: ${e.message}`);
      continue;
    }
    if (!engine) continue;
    const turn = new Chess(p.fen).turn();
    const pos = await analyzePosition(engine, p.fen, { depth: 16, movetime: 8000 });
    const best = Math.max(...pos.lines.map((l) => winForColor(l, turn)));
    const mine = pos.lines.find((l) => l.pv[0] === p.solution[0]);
    const ok = mine ? winForColor(mine, turn) >= best - 3 : pos.lines[0].pv[0] === p.solution[0];
    const note = `engine best ${pos.lines[0].pv[0]} (${Math.round(best)}%), solution ${p.solution[0]}${mine ? ` (${Math.round(winForColor(mine, turn))}%)` : ' (not in top 3)'}`;
    if (!ok) fail(`${t.id}/${p.id}: ${note}`);
    else console.log(`ok   ${t.id}/${p.id}: ${note}`);
  }
}
engine?.dispose();

if (failed) {
  console.error(`${failed} problem(s) in the lesson content`);
  process.exit(1);
}
console.log(`All lesson content verified (${OPENINGS.length} openings, ${STRATEGY.length} strategy concepts, ${TACTICS.reduce((n, t) => n + t.puzzles.length, 0)} tactics puzzles).`);
