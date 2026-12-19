/** Is `uci` an acceptable answer to a "find the best move" prompt? (the best move, or an engine-approved alternative) */
export function isAcceptableMove(uci, { bestUci, alts = [] }) {
  if (!uci) return false;
  return uci === bestUci || alts.includes(uci);
}

/** Engine lines (White POV, MultiPV) -> UCI moves within `tolerance` win% of the best one for `color`. */
export function acceptableAlternatives(lines, winOf, tolerance = 3) {
  if (!lines?.length) return [];
  const wins = lines.map((l) => winOf(l));
  const best = Math.max(...wins);
  return lines.filter((_, i) => wins[i] >= best - tolerance).map((l) => l.pv?.[0]).filter(Boolean);
}
