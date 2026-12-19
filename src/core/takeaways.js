// Key takeaways + a short story of the game, built only from the finished analysis.
import { CLASS_META, ERROR_CLASSES } from './classify.js';
import { describeResult } from './game.js';
import { PATTERNS, PHASE_LABEL, PHASES } from './patterns.js';
import { formatScore } from './winprob.js';

const name = (c) => (c === 'w' ? 'White' : 'Black');
const pct = (n) => `${Math.round(n)}%`;
const moveNo = (ply) => Math.ceil(ply / 2);
const label = (m) => `${moveNo(m.ply)}${m.color === 'w' ? '.' : '...'} ${m.san}`;

/** Which learning-tab lesson helps with a recurring pattern. */
const PATTERN_LINKS = {
  'hung-piece': { tab: 'strategy', id: 'safety', label: 'Practise the "loose pieces" check' },
  'ignored-threat': { tab: 'strategy', id: 'safety', label: 'Practise spotting threats' },
  'allowed-mate': { tab: 'tactics', id: 'back-rank', label: 'Study mating patterns' },
  'allowed-fork': { tab: 'tactics', id: 'fork', label: 'Practise forks' },
  'walked-into-pin': { tab: 'tactics', id: 'pin', label: 'Practise pins' },
  'missed-mate': { tab: 'tactics', id: 'ladder-mate', label: 'Practise mating patterns' },
  'missed-tactic': { tab: 'tactics', id: 'fork', label: 'Train tactics' },
  'missed-free-piece': { tab: 'strategy', id: 'safety', label: 'Practise the "loose pieces" check' },
  'king-safety': { tab: 'strategy', id: 'king-safety', label: 'Learn king safety' },
  'opening-error': { tab: 'openings', label: 'Learn an opening' },
  'endgame-technique': { tab: 'strategy', id: 'endgame', label: 'Study endgame principles' },
  'positional-slip': { tab: 'strategy', id: 'activity', label: 'Learn piece activity' },
};

/**
 * @param {{game: object, moves: object[], positions: object[], summary: object, userColor: 'w'|'b'|null, title?: string}} p
 */
export function buildTakeaways({ game, moves, positions, summary, userColor, title = '' }) {
  const done = moves.filter(Boolean);
  const me = userColor;
  const side = me ? summary.sides[me] : null;
  const total = done.length;
  const fullMoves = Math.ceil(total / 2);
  const result = game.result;
  const iWon = me && ((result === '1-0' && me === 'w') || (result === '0-1' && me === 'b'));
  const iLost = me && ((result === '1-0' && me === 'b') || (result === '0-1' && me === 'w'));

  // ---- turning point: the move that changed the win probability the most
  let turning = null;
  for (let i = 1; i < positions.length; i++) {
    if (!positions[i] || !positions[i - 1]) continue;
    const swing = positions[i].winWhite - positions[i - 1].winWhite;
    if (!turning || Math.abs(swing) > Math.abs(turning.swing)) turning = { ply: i, swing };
  }
  const turningMove = turning ? done[turning.ply - 1] : null;

  // ---- headline
  const accText = (c) => (summary.sides[c].accuracy == null ? '' : `${Math.round(summary.sides[c].accuracy)}% accuracy`);
  let headline;
  if (me) {
    const outcome = iWon ? 'won' : iLost ? 'lost' : result === '1/2-1/2' ? 'drew' : 'played';
    headline = `You ${outcome} as ${name(me)} in ${fullMoves} moves${accText(me) ? ` with ${accText(me)}` : ''}${side.estimatedElo ? ` (≈${side.estimatedElo} Elo performance)` : ''}.`;
  } else {
    headline = `${describeResult(result)} in ${fullMoves} moves - ${name('w')} ${accText('w') || 'n/a'}, ${name('b')} ${accText('b') || 'n/a'}.`;
  }

  const takeaways = [];
  const add = (kind, titleText, text, extra = {}) => takeaways.push({ kind, title: titleText, text, ...extra });
  const focus = me ? [me] : ['w', 'b'];

  // ---- the game's story
  if (turningMove && Math.abs(turning.swing) >= 12) {
    const mover = turningMove.color;
    const gain = (mover === 'w') === (turning.swing > 0);
    add('turning', 'Turning point', `The game turned on ${label(turningMove)} (${CLASS_META[turningMove.cls].label}): ${gain ? 'it swung the evaluation toward' : 'it handed the advantage to'} ${gain ? name(mover) : name(mover === 'w' ? 'b' : 'w')} - White's winning chances went from ${pct(positions[turning.ply - 1].winWhite)} to ${pct(positions[turning.ply].winWhite)}. ${turningMove.bestUci !== turningMove.uci && turningMove.bestSan ? `${turningMove.bestSan} was the better try.` : ''}`.trim(), { ply: turningMove.ply });
  }

  // ---- opening (the book exit is shared: whoever leaves theory first ends it for both sides)
  const exits = ['w', 'b'].map((c) => ({ c, exit: summary.sides[c].leftBook })).filter((x) => x.exit).sort((a, b) => a.exit.ply - b.exit.ply);
  if (summary.opening) {
    const first = exits[0];
    const who = first ? (me ? (first.c === me ? 'You' : 'Your opponent') : name(first.c)) : null;
    add(
      'opening',
      `Opening: ${summary.opening.name}`,
      first
        ? `${who} left theory on move ${moveNo(first.exit.ply)} with ${first.exit.san}${first.exit.alternatives?.length ? ` (theory continues ${first.exit.alternatives.slice(0, 2).join(' or ')})` : ''}.`
        : 'The game stayed inside known opening theory from start to finish.',
      { ply: first?.exit.ply, tab: 'openings' },
    );
  }

  // ---- best/worst phase
  for (const c of focus) {
    const phases = PHASES.map((p) => ({ p, acc: summary.sides[c].phases[p].accuracy, n: summary.sides[c].phases[p].n })).filter((x) => x.acc != null && x.n >= 3);
    if (phases.length >= 2) {
      const sorted = [...phases].sort((a, b) => a.acc - b.acc);
      const worst = sorted[0];
      const best = sorted.at(-1);
      if (best.acc - worst.acc >= 8) {
        add(worst.acc < 70 ? 'bad' : 'info', `${me ? 'Your' : `${name(c)}'s`} weakest phase: ${PHASE_LABEL[worst.p]}`, `${me ? 'You' : name(c)} played the ${PHASE_LABEL[worst.p].toLowerCase()} at ${pct(worst.acc)} accuracy versus ${pct(best.acc)} in the ${PHASE_LABEL[best.p].toLowerCase()}.`, { tab: worst.p === 'opening' ? 'openings' : worst.p === 'endgame' ? 'strategy' : 'tactics' });
      }
    }
  }

  // ---- converting / comeback
  if (me) {
    const mine = done.filter((m) => m.color === me);
    const peak = mine.reduce((a, m) => (m.winBefore > a.winBefore ? m : a), mine[0]);
    const missed = mine.filter((m) => m.cls === 'missed');
    if (peak && peak.winBefore >= 80 && !iWon) {
      add('bad', 'A won game slipped away', `You were winning (${pct(peak.winBefore)} at ${label(peak)}) but did not convert${missed.length ? ` - ${missed.length} missed win${missed.length > 1 ? 's' : ''}` : ''}. When ahead: trade pieces, keep your king safe and calculate forcing lines before the "clever" move.`, { ply: (missed[0] ?? peak).ply });
    }
    const low = mine.reduce((a, m) => (m.winBefore < a.winBefore ? m : a), mine[0]);
    if (low && low.winBefore <= 25 && iWon) add('good', 'Great comeback', `You were in trouble (${pct(low.winBefore)} at ${label(low)}) and still won - resilience pays off.`, { ply: low.ply });
  }

  // ---- brilliancies
  const brilliant = done.filter((m) => (me ? m.color === me : true) && (m.cls === 'brilliant' || m.cls === 'great'));
  if (brilliant.length) {
    const top = brilliant.find((m) => m.cls === 'brilliant') ?? brilliant[0];
    add('good', `${CLASS_META[top.cls].label} ${me ? 'play' : 'moment'}`, `${label(top)} was the highlight${brilliant.length > 1 ? ` (you found ${brilliant.length} standout moves)` : ''}. ${top.lesson?.text ?? ''}`.trim(), { ply: top.ply });
  }

  // ---- recurring mistake patterns
  const tagCounts = {};
  for (const m of done) {
    if (!ERROR_CLASSES.includes(m.cls) || (me && m.color !== me)) continue;
    for (const t of m.tags ?? []) tagCounts[t] = (tagCounts[t] ?? 0) + 1;
  }
  const patterns = Object.entries(tagCounts).sort((a, b) => b[1] - a[1]).slice(0, 2);
  for (const [tag, n] of patterns) {
    const pat = PATTERNS[tag];
    const firstMove = done.find((m) => (!me || m.color === me) && m.tags?.includes(tag));
    add('bad', `${pat.label}${n > 1 ? ` (×${n})` : ''}`, `${pat.tip}${firstMove ? ` First seen at ${label(firstMove)}.` : ''}`, { ply: firstMove?.ply, link: PATTERN_LINKS[tag] });
  }

  // ---- clean game
  if (!patterns.length && focus.every((c) => summary.sides[c].counts.blunder + summary.sides[c].counts.mistake === 0)) {
    add('good', 'A clean game', `${me ? 'You made' : 'Neither side made'} no mistakes or blunders. Accuracy tells the rest of the story.`);
  }

  // ---- key moments list (mistakes + highlights, chronological)
  const moments = done
    .filter((m) => (!me || m.color === me) && (ERROR_CLASSES.includes(m.cls) || m.cls === 'brilliant' || m.cls === 'great'))
    .map((m) => ({ ply: m.ply, label: label(m), cls: m.cls, text: m.cls === 'brilliant' || m.cls === 'great' ? `${CLASS_META[m.cls].label}: ${m.lesson?.title ?? ''}` : `${CLASS_META[m.cls].label} - ${m.bestSan && m.bestUci !== m.uci ? `${m.bestSan} was better (${m.bestScoreText})` : 'see the coach comment'}` }))
    .slice(0, 8);

  // ---- next steps
  const nextSteps = [];
  const seen = new Set();
  for (const t of takeaways) {
    const link = t.link ?? (t.tab ? { tab: t.tab, label: t.tab === 'openings' ? 'Review the opening' : t.tab === 'strategy' ? 'Study strategy' : 'Train tactics' } : null);
    if (link && !seen.has(link.label)) {
      seen.add(link.label);
      nextSteps.push(link);
    }
  }
  if (me && moments.some((m) => ERROR_CLASSES.includes(m.cls))) nextSteps.push({ tab: 'train', label: 'Retry your mistakes in the trainer' });
  const steps = nextSteps.slice(0, 3);
  steps.push({ quiz: true, label: 'Replay this game in Coach Quiz mode' });

  const story = [headline];
  if (turningMove && takeaways[0]?.kind === 'turning') story.push(takeaways[0].text);
  if (summary.opening) story.push(`Opening: ${summary.opening.eco} ${summary.opening.name}.`);
  story.push(`Final evaluation: ${formatScore(positions.at(-1)?.scoreWhite)}.`);

  return {
    title: title || `${game.headers.White ?? 'White'} vs ${game.headers.Black ?? 'Black'}`,
    perspective: me,
    headline,
    story,
    takeaways: takeaways.slice(0, 6),
    moments,
    nextSteps: steps,
    turningPoint: turningMove ? { ply: turningMove.ply, san: turningMove.san, color: turningMove.color, swing: Math.round(turning.swing) } : null,
  };
}

/**
 * Every tactical moment in a finished game (forks, pins, discoveries, mates, sacrifices, free pieces ... and missed ones),
 * for the "Tactics in this game" list.
 * @returns {{ply: number, san: string, color: 'w'|'b', kind: string, label: string, cls: string}[]}
 */
export function tacticsInGame(moves) {
  const out = [];
  for (const m of moves) {
    if (!m) continue;
    const f = m.facts;
    const push = (kind, text) => out.push({ ply: m.ply, san: m.san, color: m.color, kind, label: text, cls: m.cls });
    if (f.checkmate) push('mate', 'Checkmate');
    else if (f.fork) push('fork', 'Fork');
    else if (f.discoveredCheck) push('discovered', 'Discovered check');
    else if (f.discovered?.length) push('discovered', 'Discovered attack');
    else if (f.pinsOpp?.length) push(f.pinsOpp[0].kind === 'skewer' ? 'skewer' : 'pin', f.pinsOpp[0].kind === 'skewer' ? 'Skewer' : 'Pin');
    else if (m.cls === 'brilliant') push('sacrifice', 'Sacrifice');
    else if (f.captured && f.hangingOppBefore?.some((h) => h.square === f.to) && m.cls !== 'blunder') push('free', 'Won a loose piece');
    else if (f.threatenedMates?.length && m.cls !== 'blunder') push('mate-threat', 'Mate threat');
    if (ERROR_CLASSES.includes(m.cls) && m.tags?.some((t) => t === 'missed-tactic' || t === 'missed-mate' || t === 'missed-free-piece')) push('missed', 'Missed tactic');
    if (ERROR_CLASSES.includes(m.cls) && m.tags?.includes('allowed-fork')) push('allowed', 'Allowed a fork');
  }
  return out;
}
