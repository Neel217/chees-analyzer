// Game phases and the recurring-mistake taxonomy used by the weakness dashboard.
import { Chess } from 'chess.js';
import { PIECE_VALUE } from './tactics.js';

export const PHASES = ['opening', 'middlegame', 'endgame'];
export const PHASE_LABEL = { opening: 'Opening', middlegame: 'Middlegame', endgame: 'Endgame' };

/** Opening / middlegame / endgame from material (non-pawn, both sides) and the move number. */
export function gamePhase(fen) {
  const parts = fen.split(' ');
  let total = 0;
  let queens = 0;
  for (const ch of parts[0]) {
    const t = ch.toLowerCase();
    if (t === 'q') queens++;
    if ('nbrq'.includes(t) && /[a-z]/i.test(ch)) total += PIECE_VALUE[t];
  }
  const fullmove = Number(parts[5]) || 1;
  if (total <= 26 || (queens === 0 && total <= 30)) return 'endgame';
  return fullmove <= 10 ? 'opening' : 'middlegame';
}

export const PATTERNS = {
  'hung-piece': { label: 'Leaving pieces hanging', tip: 'Before every move, ask: what does this leave undefended? Do a quick "loose pieces" scan.' },
  'ignored-threat': { label: "Ignoring the opponent's threat", tip: 'After each opponent move ask "what is he threatening now?" before you start your own plan.' },
  'allowed-mate': { label: 'Allowing mate threats', tip: 'Check every forcing reply (checks, captures, threats) your opponent has before moving, especially near your king.' },
  'allowed-fork': { label: 'Walking into forks', tip: 'Knights jump: look at squares a knight can reach with check or double attacks.' },
  'walked-into-pin': { label: 'Walking into pins', tip: 'Avoid lining up pieces with your king/queen on the same line as an enemy bishop or rook.' },
  'missed-mate': { label: 'Missing forced mates', tip: 'When the opponent king is exposed, list every check first - forcing lines are cheap to calculate.' },
  'missed-tactic': { label: 'Missing tactics (forks, pins, skewers)', tip: 'Daily tactics puzzles train pattern recognition; scan for forks and pins every move.' },
  'missed-free-piece': { label: 'Missing free material', tip: 'Start each move by checking what your opponent just left undefended.' },
  'king-safety': { label: 'Careless king safety', tip: 'Castle early and be wary of pushing the pawns in front of your king.' },
  'opening-error': { label: 'Opening slips', tip: 'Learn the first 8-10 moves of your main openings and the ideas behind them.' },
  'endgame-technique': { label: 'Endgame technique', tip: 'Study basic king-and-pawn and rook endgames; activate your king.' },
  'positional-slip': { label: 'Positional / strategic slips', tip: 'Compare candidate moves by piece activity and structure, not just material.' },
};

/**
 * Tag one error move (mistake / blunder / missed win) with the recurring patterns it shows.
 * @returns {string[]} keys of PATTERNS (at least one)
 */
export function tagMistake({ facts, best, refutation, phase, leftBook, missedMate, mateAgainst }) {
  const tags = new Set();
  if (facts.allowedMates?.length || mateAgainst != null) tags.add('allowed-mate');
  if (missedMate != null) tags.add('missed-mate');
  if (facts.hangingOwn?.some((h) => h.value >= 3) || refutation?.captured && PIECE_VALUE[refutation.captured] >= 3 && facts.hangingOwnAll?.some((h) => h.square === refutation.to)) tags.add('hung-piece');
  if (!tags.has('hung-piece') && facts.hangingOwnBefore?.some((h) => h.value >= 3 && facts.hangingOwnAll?.some((a) => a.square === h.square && a.type === h.type))) tags.add('ignored-threat');
  if (refutation?.fork) tags.add('allowed-fork');
  if (facts.pinsOwn?.length) tags.add('walked-into-pin');
  if (best) {
    if (best.winsHanging && best.captured) tags.add('missed-free-piece');
    else if (best.fork || best.pinsOpp?.length || best.discovered?.length || (best.gain != null && best.gain >= 2) || best.check) tags.add('missed-tactic');
  }
  if (facts.kingSafety?.ownWeakened || facts.kingSafety?.uncastledLong) tags.add('king-safety');
  if (phase === 'opening' && (leftBook || tags.size === 0)) tags.add('opening-error');
  if (tags.size === 0) tags.add(phase === 'endgame' ? 'endgame-technique' : 'positional-slip');
  return [...tags];
}

/** Count legal moves helper for quiz heuristics. */
export const legalCount = (fen) => new Chess(fen).moves().length;
