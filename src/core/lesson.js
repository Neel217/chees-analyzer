// The "teaching" layer of the coach: after saying WHAT happened (coach.js) it explains WHY the idea is good
// (or bad) and states the general principle to remember. Spoken by the voice coach and shown as "Lesson".
import { PATTERNS } from './patterns.js';

const GOOD = new Set(['brilliant', 'great', 'best', 'good', 'book']);

const PRINCIPLES = {
  mate: ['Look for forcing moves', 'Always check forcing moves first - checks, captures and threats. When they line up, the game ends. A habit of "checks, captures, threats" on every move wins games.'],
  fork: ['Forks', 'A fork attacks two valuable things with one piece, so your opponent can only save one. Knights and queens fork best - before each move, look for a square from which your piece touches two targets.'],
  pin: ['Pins', 'A pinned piece cannot move without exposing something more valuable behind it, which makes it a target. Pile up attackers on a pinned piece and break the pin only when it is safe.'],
  skewer: ['Skewers', 'A skewer is a pin in reverse: the valuable piece must move and the piece behind it falls. Rooks, bishops and queens on open lines create skewers.'],
  discovered: ['Discovered attacks', 'Moving one piece to unmask another creates two threats at once, and the opponent can only answer one. Look for pieces that stand in front of your own bishop, rook or queen.'],
  free: ['Loose pieces', 'Free material is the easiest advantage in chess. Before every move ask "what did my opponent just leave undefended?" - and ask the same about your own pieces.'],
  threat: ['Making threats', 'Threats keep the initiative. When each of your moves forces a reply, your opponent never gets time to carry out their own plan.'],
  safety: ['Safety first', 'Before you attack, make sure your own pieces are safe. Spotting your opponent\'s threat on every single move is the habit that separates strong players from the rest.'],
  castle: ['King safety', 'Castling tucks the king behind its pawns and brings a rook into the game - usually worth doing before move ten. A king stuck in the middle is the most common cause of quick losses.'],
  develop: ['Development', 'In the opening, bring out knights and bishops toward the centre, castle early, and avoid moving the same piece twice. Every tempo spent on development is a tempo your opponent has to answer.'],
  promote: ['Passed pawns', 'A pawn that reaches the last rank becomes a queen, so the threat of promotion ties the whole enemy army down. Push passed pawns when the way is safe.'],
  sacrifice: ['Sacrifices', 'Material is a means, not the goal. A sacrifice is justified when it buys something bigger - a forced mate, an exposed king, or a lasting initiative. Calculate the forcing lines to the end before you play it.'],
  only: ['Only moves', 'When only one move holds the position, the lesson is to calculate forcing replies before choosing, instead of playing the first natural-looking move. Ask "what is my opponent threatening?" and test each candidate against it.'],
  book: ['Opening theory', 'Opening theory is the accumulated wisdom of strong players. Knowing the first moves of your openings saves time and energy - and keeps you out of early trouble - but know the ideas, not just the moves.'],
  recapture: ['Recaptures', 'When material is exchanged, recapture in the way that keeps your pieces active and your pawn structure healthy - not automatically with the nearest piece.'],
  trade: ['Trading pieces', 'When you are ahead in material, trade pieces to simplify; when you are behind, avoid trades and keep tension. Every exchange changes who benefits.'],
  endgame: ['Endgames', 'In the endgame the king turns into a fighting piece - bring it toward the centre - and passed pawns decide games. Rooks belong behind passed pawns.'],
  middlegame: ['Piece activity', 'In the middlegame, active pieces beat passive ones. Improve your worst-placed piece, put rooks on open files and look for targets before you commit to a plan.'],
  opening: ['Opening principles', 'Fight for the centre, develop your pieces, castle, and do not hunt pawns with the queen too early.'],
};

function pickPrinciple(ctx) {
  const f = ctx.facts;
  if (f.checkmate || (ctx.mateAfterSide && ctx.mateAfterSide === f.color) || ctx.missedMate != null) return 'mate';
  if (f.fork) return 'fork';
  if (f.discovered?.length) return 'discovered';
  if (f.pinsOpp?.length) return f.pinsOpp[0].kind === 'skewer' ? 'skewer' : 'pin';
  if (ctx.sacrificeJustified) return 'sacrifice';
  if (f.promotion) return 'promote';
  if (f.captured && f.hangingOppBefore?.some((h) => h.square === f.to) && !(ctx.prevCaptured && f.to === ctx.prevTo)) return 'free';
  if (f.threatenedMates?.length) return 'threat';
  if (f.stoppedMateThreat || f.escaped || f.protectedPieces?.length) return 'safety';
  if (f.castle) return 'castle';
  if (ctx.cls === 'great') return 'only';
  if (f.captured && ctx.prevCaptured && f.to === ctx.prevTo) return 'recapture';
  if (ctx.inBook) return 'book';
  if (f.developing && ctx.phase === 'opening') return 'develop';
  if (f.captured && f.materialAfter > 2) return 'trade';
  if (ctx.phase === 'endgame') return 'endgame';
  if (ctx.phase === 'opening') return 'opening';
  return 'middlegame';
}

/**
 * @param {object} ctx  the same context coach.js receives
 * @returns {{title: string, text: string}}
 */
export function buildLesson(ctx) {
  if (ctx.facts.stalemate) return { title: 'Stalemate', text: 'Stalemate is a draw: when you are winning, always make sure your opponent still has a legal move.' };
  if (!GOOD.has(ctx.cls)) {
    // Mistakes teach through the recurring-pattern tip.
    const tag = ctx.tags?.[0];
    const pat = tag ? PATTERNS[tag] : null;
    if (pat) return { title: pat.label, text: `${pat.tip} Make this check a habit before every move.` };
    return { title: 'Think before you move', text: 'Before you move, check your opponent\'s last move for threats, then compare two or three candidate moves instead of playing the first one you see.' };
  }
  const key = pickPrinciple(ctx);
  const [title, text] = PRINCIPLES[key];
  const why =
    ctx.cls === 'brilliant'
      ? 'This works because every reply was checked against the forcing lines - the engine confirms the sacrifice holds. '
      : ctx.cls === 'great'
        ? `This is the only move that keeps the balance: ${ctx.secondSan ? `${ctx.secondSan} and other tries fail. ` : 'the alternatives all slip. '}`
        : ctx.cls === 'best'
          ? 'It is the engine\'s first choice because it improves your position without giving your opponent anything. '
          : '';
  return { title, text: `${why}${text}` };
}

export const PRINCIPLE_KEYS = Object.keys(PRINCIPLES);
