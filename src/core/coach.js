// Turns engine numbers + tactical facts into a conversational `coach_comment`.
//
// The generator is deterministic (phrasing variants are picked from the ply
// number) so the same game always produces the same commentary. It talks like a
// coach: what the move does, what it allows, why the engine's choice works, and
// who is better now - in plain English, no engine jargon.
import { PIECE_NAME } from './tactics.js';
import { describeBalance } from './winprob.js';
import { CLASS_META } from './classify.js';

const sideName = (c) => (c === 'w' ? 'White' : 'Black');
const otherColor = (c) => (c === 'w' ? 'b' : 'w');
const pick = (options, seed) => options[Math.abs(seed) % options.length];
const pct = (n) => `${Math.round(n)}%`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const piece = (t) => PIECE_NAME[t];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Possessive for a side: "your", "your opponent's", or "White's". */
function poss(ctx, color) {
  if (!ctx.userColor) return `${sideName(color)}'s`;
  return color === ctx.userColor ? 'your' : "your opponent's";
}
/** Subject-ish label for a side: "you", "your opponent", or "White". */
function who(ctx, color) {
  if (!ctx.userColor) return sideName(color);
  return color === ctx.userColor ? 'you' : 'your opponent';
}

function listTargets(targets) {
  const names = targets.map((t) => `${piece(t.type)} on ${t.square}`);
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

const lineText = (san, n = 3) => (san?.length ? san.slice(0, n).join(' ') : '');

// --------------------------------------------------------------- what a move does

/** Things worth saying about what a move accomplishes, strongest first. */
function moveEffects(ctx, f, { forBest = false } = {}) {
  const opp = otherColor(f.color);
  const out = [];
  const push = (weight, text) => out.push({ weight, text });

  if (f.checkmate) return [{ weight: 100, text: 'delivers checkmate' }];
  if (f.fork) push(90, `forks ${poss(ctx, opp)} ${listTargets(f.fork.targets)}`);
  if (f.discovered?.length) {
    const d = f.discovered[0];
    push(
      f.discoveredCheck ? 88 : 80,
      `uncovers a ${f.discoveredCheck ? 'discovered check' : 'discovered attack'} - the ${piece(d.attacker.type)} on ${d.attacker.square} now hits the ${piece(d.target.type)} on ${d.target.square}`,
    );
  }
  if (f.pinsOpp?.length) {
    const p = f.pinsOpp[0];
    const behind = p.behind.type === 'k' ? 'the king' : `the ${piece(p.behind.type)} on ${p.behind.square}`;
    push(
      p.absolute ? 78 : 70,
      p.kind === 'skewer'
        ? `skewers the ${piece(p.pinned.type)} on ${p.pinned.square} (once it moves, ${behind} is next)`
        : `pins the ${piece(p.pinned.type)} on ${p.pinned.square} to ${behind}${p.absolute ? ', so it cannot move' : ''}`,
    );
  }
  if (f.captured && !f.enPassant) {
    const recapture = ctx.prevCaptured && f.to === ctx.prevTo;
    const free = !recapture && f.hangingOppBefore?.some((h) => h.square === f.to);
    push(
      recapture ? 62 : free ? 85 : 60,
      recapture ? `recaptures the ${piece(f.captured)} on ${f.to}` : free ? `grabs the loose ${piece(f.captured)} on ${f.to}` : `takes the ${piece(f.captured)} on ${f.to}`,
    );
  } else if (f.enPassant) push(60, 'captures en passant');
  if (f.promotion) push(84, `promotes to a ${piece(f.promotion)}`);
  if (f.stoppedMateThreat) push(82, `stops ${poss(ctx, opp)} mate threat`);
  if (f.escaped) push(75, `rescues the ${piece(f.piece)} from the attack`);
  if (f.protectedPieces?.length) push(65, `defends the ${piece(f.protectedPieces[0].type)} on ${f.protectedPieces[0].square}`);
  if (f.threatenedMates?.length) push(77, `threatens mate with ${f.threatenedMates[0]}`);
  if (f.check && !f.fork && !f.discoveredCheck) push(55, 'gives check');
  if (f.hangingOpp?.length && !f.captured && !f.fork) {
    const h = f.hangingOpp[0];
    push(66, `attacks ${poss(ctx, opp)} ${h.undefended ? 'undefended ' : ''}${piece(h.type)} on ${h.square}`);
  }
  if (f.castle) push(58, `castles ${f.castle}side - the king is safer and the rook joins the game`);
  if (f.kingSafety?.oppExposed && !forBest) push(50, `makes ${poss(ctx, opp)} king feel uncomfortable`);
  if (f.developing && ctx.phase === 'opening') push(45, `develops the ${piece(f.piece)} toward the centre`);
  return out.sort((a, b) => b.weight - a.weight);
}

/** "It forks ... . It also attacks ..." */
function effectSentences(effects) {
  const [first, second] = effects;
  if (!first) return [];
  const out = [`It ${first}.`];
  if (second) out.push(`It also ${second}.`);
  return out;
}

/** Why a move is bad: what it hangs, allows, or weakens. */
function moveProblems(ctx, { soft = false } = {}) {
  const { facts: f } = ctx;
  const out = [];
  const opp = otherColor(f.color);
  const ref = soft ? null : ctx.refutation;

  // Mate warnings are only useful for moves that could have been avoided.
  if (!soft) {
    if (f.allowedMates?.length) out.push(`it allows ${f.allowedMates[0]} - checkmate`);
    else if (ctx.mateAgainst != null) out.push(`it lets ${who(ctx, opp)} force mate in ${ctx.mateAgainst}`);
  }

  if (f.hangingOwn?.length && !ctx.sacrificeJustified) {
    const h = f.hangingOwn[0];
    out.push(`it leaves ${poss(ctx, f.color)} ${piece(h.type)} on ${h.square} ${h.undefended ? 'undefended' : 'hanging to a cheaper piece'}`);
  } else if (!f.allowedMates?.length && f.hangingOwnBefore?.length && !f.escaped && !f.protectedPieces?.length) {
    const still = f.hangingOwnBefore.find((h) => f.hangingOwnAll.some((a) => a.square === h.square && a.type === h.type));
    if (still && still.value >= 3) out.push(`it ignores the threat to ${poss(ctx, f.color)} ${piece(still.type)} on ${still.square}`);
  }

  if (ref && !f.allowedMates?.length) {
    if (ref.checkmate) out.push(`${ref.san} would be mate`);
    else if (ref.fork) out.push(`${who(ctx, opp)} can answer ${ref.san}, forking the ${listTargets(ref.fork.targets)}`);
    else if (ref.captured && ref.captured !== 'p') out.push(`${who(ctx, opp)} can simply play ${ref.san}, winning the ${piece(ref.captured)}`);
    else if (ref.captured) out.push(`${who(ctx, opp)} can pick up a pawn with ${ref.san}`);
    else if (ref.check) out.push(`${ref.san} comes with check and ${poss(ctx, opp)} attack keeps rolling`);
    else if (ref.pinsOpp?.length) {
      const p = ref.pinsOpp[0];
      out.push(`${ref.san} would pin ${poss(ctx, f.color)} ${piece(p.pinned.type)} on ${p.pinned.square}`);
    } else if (ref.discovered?.length) out.push(`${ref.san} would unleash a discovered attack`);
  }

  if (f.pinsOwn?.length && out.length < 3) {
    const p = f.pinsOwn[0];
    out.push(`the ${piece(p.pinned.type)} on ${p.pinned.square} is now pinned to ${p.behind.type === 'k' ? 'the king' : `the ${piece(p.behind.type)}`}`);
  }
  if (f.kingSafety?.uncastledLong) out.push(`${poss(ctx, f.color)} king is still stuck in the centre`);
  else if (f.kingSafety?.ownWeakened && !f.castle) out.push(`it weakens the shelter around ${poss(ctx, f.color)} king`);

  const lost = Math.max(f.materialBefore - f.materialAfter, ctx.sacrificeSwing != null ? -ctx.sacrificeSwing : 0);
  if (lost >= 2 && !f.hangingOwn?.length && !out.length && !ctx.sacrificeJustified) out.push(`it drops about ${plural(Math.round(lost), 'point')} of material in the main line`);
  return out;
}

/** Why the engine's move works (used for mistakes, quiz answers and trainer feedback). */
export function explainBestMove(ctx) {
  const b = ctx.best;
  const san = ctx.bestSan;
  if (!san) return '';
  if (!b) return `${san} was the engine's top choice (${ctx.bestScoreText}).`;
  const reasons = [];
  if (ctx.missedMate != null) reasons.push(b.checkmate ? 'is checkmate' : `leads to a forced mate in ${ctx.missedMate}`);
  const effects = moveEffects(ctx, b, { forBest: true }).map((e) => e.text);
  reasons.push(...effects.slice(0, 2));
  if (b.gain != null && b.gain >= 2 && !b.captured) reasons.push(`wins about ${plural(Math.round(b.gain), 'point')} of material by force`);
  else if (b.gain != null && b.gain >= 2 && b.captured) reasons.push(`comes out about ${plural(Math.round(b.gain), 'point')} ahead after the exchanges`);
  const uniq = [...new Set(reasons)].slice(0, 3);
  const line = ctx.bestLineSan?.length > 1 ? ` The idea: ${lineText(ctx.bestLineSan, 4)}.` : '';
  if (!uniq.length) return `${san} was the move (${ctx.bestScoreText}) - it keeps everything protected and holds the balance.${line}`;
  return `${san} was the move: it ${uniq.join(', and ')}.${line}`;
}

function balanceTail(ctx) {
  if (ctx.mateAfterSide) return `${sideName(ctx.mateAfterSide)} now has a forced mate in ${ctx.mateAfterN}.`;
  const { text } = describeBalance(ctx.whiteWinAfter);
  return `${text} (${ctx.afterScoreText})`;
}

const HEADLINES = {
  brilliant: [
    (c) => `Brilliant! ${c.san} is a stunning find.`,
    (c) => `Wow - ${c.san}!! A real sacrifice, and the engine confirms it works.`,
    (c) => `${c.san}!! That's the kind of move you remember.`,
  ],
  great: [
    (c) => `Great move! ${c.san} is the only one that keeps things together.`,
    (c) => `Nice find - ${c.san} is critical here${c.secondSan ? `; ${c.secondSan} would have sunk to ${pct(c.winSecond)}` : ''}.`,
    (c) => `${c.san} - exactly right. Most other moves let the advantage slip.`,
  ],
  book: [(c) => `${c.san} - straight out of the opening book.`, (c) => `${c.san} is a standard theory move.`],
  best: [
    (c) => `${c.san} is the best move.`,
    (c) => `${c.san} - exactly what the engine wants.`,
    (c) => `Top choice: ${c.san}.`,
    (c) => `Spot on, ${c.san} is the strongest move here.`,
  ],
  good: [
    (c) => `${c.san} is a good, solid move.`,
    (c) => `${c.san} keeps the balance.`,
    (c) => `Fine move - ${c.san} doesn't give anything away.`,
  ],
  inaccuracy: [
    (c) => `${c.san} is a small inaccuracy - ${poss(c, c.color)} winning chances slip from ${pct(c.winBefore)} to ${pct(c.winAfter)}.`,
    (c) => `Hmm, ${c.san} is playable but not the most precise (${pct(c.winBefore)} → ${pct(c.winAfter)}).`,
  ],
  mistake: [
    (c) => `${c.san} is a mistake - ${poss(c, c.color)} winning chances fall from ${pct(c.winBefore)} to ${pct(c.winAfter)}.`,
    (c) => `That's a mistake. ${c.san} hands over ${pct(c.loss)} of the win probability.`,
  ],
  blunder: [
    (c) => `Ouch - ${c.san} is a blunder! ${cap(poss(c, c.color))} chances drop from ${pct(c.winBefore)} to ${pct(c.winAfter)}.`,
    (c) => `${c.san}?? That's a serious blunder - from ${pct(c.winBefore)} down to ${pct(c.winAfter)}.`,
  ],
  missed: [
    (c) => `${c.san} lets the win slip away - ${poss(c, c.color)} edge shrinks from ${pct(c.winBefore)} to ${pct(c.winAfter)}.`,
    (c) => `A missed chance! The game was there to be won, but ${c.san} gives it back (${pct(c.winBefore)} → ${pct(c.winAfter)}).`,
  ],
};

/**
 * @param {object} ctx  see analyze.js `analyzeMove`
 * @returns {string}
 */
export function buildCoachComment(ctx) {
  const { cls, facts } = ctx;
  const parts = [];
  const bad = cls === 'inaccuracy' || cls === 'mistake' || cls === 'blunder' || cls === 'missed';

  if (facts.checkmate) {
    const you = ctx.userColor && facts.color === ctx.userColor;
    parts.push(`Checkmate! ${cap(who(ctx, facts.color))} ${you ? 'win' : 'wins'} with ${ctx.san}.`);
    const fx = moveEffects(ctx, { ...facts, checkmate: false, fork: null, pinsOpp: [] }).slice(0, 1).map((e) => e.text);
    if (fx.length) parts.push(`The final blow ${fx[0]}.`);
    if (cls === 'brilliant' || cls === 'great') parts.push(`${CLASS_META[cls].label} finish.`);
    return parts.join(' ');
  }
  if (facts.stalemate) return `${ctx.san} ends the game in stalemate - it's a draw.`;

  // --- headline
  if (ctx.forced) parts.push(`${ctx.san} is forced - it's the only legal move.`);
  else parts.push(pick(HEADLINES[cls], ctx.ply)(ctx));

  // --- opening theory
  if (ctx.inBook && ctx.opening) {
    parts.push(`This is the ${ctx.opening.name} (${ctx.opening.eco}).`);
  } else if (ctx.leftBook) {
    const alts = ctx.bookAlternatives?.map((a) => a.san).filter((s) => s !== ctx.san);
    parts.push(
      `This is where ${who(ctx, facts.color)} leave${ctx.userColor && facts.color === ctx.userColor ? '' : 's'} the book${ctx.opening ? ` of the ${ctx.opening.name}` : ''}${alts?.length ? ` - theory continues with ${alts.slice(0, 3).join(' or ')}` : ''}.`,
    );
  }

  if (!bad && cls !== 'book') {
    // --- what the move accomplishes
    parts.push(...effectSentences(moveEffects(ctx, facts).slice(0, 2).map((e) => e.text)));
    if (ctx.sacrificeJustified) {
      parts.push(`It gives up about ${plural(Math.abs(Math.round(ctx.sacrificeSwing)), 'point')} of material, but the attack is worth more.`);
    }
    if (cls === 'good' && ctx.bestSan && ctx.bestSan !== ctx.san && ctx.loss >= 1.5) {
      parts.push(`${ctx.bestSan} was slightly more precise (${ctx.bestScoreText}).`);
    }
    const prob = moveProblems(ctx, { soft: true });
    if (prob.length && cls !== 'brilliant' && cls !== 'best') parts.push(`Just watch out: ${prob[0]}.`);
  } else if (bad) {
    // --- what went wrong, then why the best move would have worked
    const prob = moveProblems(ctx);
    if (prob.length) parts.push(`${cap(prob.slice(0, 2).join(', and '))}.`);
    const why = explainBestMove(ctx);
    if (why) parts.push(why);
  }

  parts.push(balanceTail(ctx));
  return parts.join(' ');
}
