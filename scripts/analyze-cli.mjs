// Analyse a game from the terminal with the very same pipeline the web app uses.
//
//   npm run analyze -- opera-game            # a bundled famous game (see src/data/famous.js)
//   npm run analyze -- path/to/game.pgn      # a PGN file
//   npm run analyze -- opera-game --depth 14 --json
import { readFileSync, existsSync } from 'node:fs';
import { FAMOUS_GAMES, famousById } from '../src/data/famous.js';
import { parseGame } from '../src/core/game.js';
import { analyzeGame } from '../src/core/analyze.js';
import { CLASS_META } from '../src/core/classify.js';
import { formatScore } from '../src/core/winprob.js';
import { startNodeEngine } from './lib/node-engine.mjs';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const target = args.find((a) => !a.startsWith('--') && a !== flag('depth') );
if (!target) {
  console.error('Usage: npm run analyze -- <famous-id | file.pgn> [--depth N] [--json]');
  console.error('Famous ids:', FAMOUS_GAMES.map((g) => g.id).join(', '));
  process.exit(1);
}

const pgn = famousById(target)?.pgn ?? (existsSync(target) ? readFileSync(target, 'utf8') : null);
if (!pgn) {
  console.error(`"${target}" is neither a famous game id nor a file.`);
  process.exit(1);
}

const depth = Number(flag('depth', 14));
const game = parseGame(pgn);
const engine = await startNodeEngine();
console.error(`Engine: ${engine.id}  depth ${depth}  ${game.moves.length} plies`);

const t0 = Date.now();
const result = await analyzeGame(game, engine, {
  depth,
  movetime: 6000,
  onProgress: ({ done, total }) => process.stderr.write(`\r  ${done}/${total}`),
});
engine.dispose();
console.error(`\n  done in ${((Date.now() - t0) / 1000).toFixed(1)}s\n`);

if (args.includes('--json')) {
  console.log(JSON.stringify(result.moves, null, 2));
  process.exit(0);
}

for (const m of result.moves) {
  const meta = CLASS_META[m.cls];
  const num = m.color === 'w' ? `${Math.ceil(m.ply / 2)}.` : '    ';
  console.log(
    `${num.padEnd(4)} ${m.san.padEnd(8)} ${meta.label.padEnd(10)} ${String(Math.round(m.winBefore)).padStart(3)}% → ${String(Math.round(m.winAfter)).padStart(3)}%  best ${String(m.bestSan ?? '-').padEnd(7)} ${formatScore(result.positions[m.ply].scoreWhite).padStart(6)}`,
  );
  if (args.includes('--comments')) console.log(`        ${m.coach_comment}`);
}
const { sides } = result.summary;
console.log('\nAccuracy  White', sides.w.accuracy?.toFixed(1), ' Black', sides.b.accuracy?.toFixed(1));
console.log('White', JSON.stringify(sides.w.counts));
console.log('Black', JSON.stringify(sides.b.counts));
