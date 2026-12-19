// Replays every bundled famous game through chess.js and reports problems.
import { FAMOUS_GAMES } from '../src/data/famous.js';
import { parseGame } from '../src/core/game.js';
import { Chess } from 'chess.js';

let failed = 0;
for (const game of FAMOUS_GAMES) {
  try {
    const parsed = parseGame(game.pgn);
    const end = new Chess(parsed.fens.at(-1));
    const note = end.isCheckmate() ? 'checkmate' : `result ${parsed.result}`;
    console.log(`ok   ${game.id.padEnd(28)} ${String(parsed.moves.length).padStart(3)} plies  (${note})`);
  } catch (err) {
    failed++;
    console.error(`FAIL ${game.id}: ${err.message}`);
  }
}
if (failed) {
  console.error(`${failed} game(s) failed validation`);
  process.exit(1);
}
console.log(`All ${FAMOUS_GAMES.length} famous games are legal.`);
