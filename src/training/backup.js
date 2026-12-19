// JSON backup / restore of all training data, with strict validation of imported files.
import { Chess } from 'chess.js';
import { PHASES } from '../core/patterns.js';

export const BACKUP_APP = 'chess-coach';
export const BACKUP_VERSION = 1;
const MAX_BYTES = 8_000_000;

const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

function cleanGame(g) {
  if (!g || typeof g !== 'object' || !str(g.id)) return null;
  if (g.color !== 'w' && g.color !== 'b') return null;
  const phases = {};
  for (const p of PHASES) {
    const [sum, n] = Array.isArray(g.phases?.[p]) ? g.phases[p] : [0, 0];
    phases[p] = [num(sum), Math.max(0, Math.floor(num(n)))];
  }
  const numMap = (o) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, v]) => k.length < 40 && Number.isFinite(v)).slice(0, 40));
  return {
    id: str(g.id),
    title: str(g.title, 120),
    source: str(g.source, 20) || null,
    color: g.color,
    result: ['win', 'loss', 'draw'].includes(g.result) ? g.result : null,
    opponent: str(g.opponent, 40),
    opponentRating: Number.isFinite(g.opponentRating) ? g.opponentRating : null,
    endedAt: num(g.endedAt, Date.now()),
    analysedAt: num(g.analysedAt, Date.now()),
    depth: num(g.depth),
    plies: num(g.plies),
    accuracy: Number.isFinite(g.accuracy) ? g.accuracy : null,
    acpl: Number.isFinite(g.acpl) ? g.acpl : null,
    estimatedElo: Number.isFinite(g.estimatedElo) ? g.estimatedElo : null,
    opening: g.opening && str(g.opening.name) ? { eco: str(g.opening.eco, 4), name: str(g.opening.name, 120) } : null,
    leftBookPly: Number.isFinite(g.leftBookPly) ? g.leftBookPly : null,
    counts: numMap(g.counts),
    phases,
    patterns: numMap(g.patterns),
  };
}

function cleanPuzzle(p) {
  if (!p || typeof p !== 'object' || !str(p.id) || p.side !== 'w' && p.side !== 'b') return null;
  if (!UCI.test(str(p.bestUci, 5))) return null;
  try {
    new Chess(str(p.fen, 100));
  } catch {
    return null;
  }
  const alts = (Array.isArray(p.alts) ? p.alts : []).filter((u) => typeof u === 'string' && UCI.test(u)).slice(0, 5);
  return {
    id: str(p.id, 40),
    fen: str(p.fen, 100),
    side: p.side,
    bestUci: p.bestUci,
    bestSan: str(p.bestSan, 12),
    alts: alts.length ? alts : [p.bestUci],
    line: (Array.isArray(p.line) ? p.line : []).slice(0, 6).map((x) => str(x, 12)),
    why: str(p.why, 500),
    playedSan: str(p.playedSan, 12),
    cls: ['mistake', 'blunder', 'missed'].includes(p.cls) ? p.cls : 'mistake',
    loss: num(p.loss),
    tags: (Array.isArray(p.tags) ? p.tags : []).slice(0, 5).map((x) => str(x, 30)),
    gameId: str(p.gameId, 80),
    title: str(p.title, 80),
    ply: num(p.ply),
    createdAt: num(p.createdAt, Date.now()),
    due: num(p.due, Date.now()),
    interval: Math.max(0, num(p.interval)),
    ease: Math.min(3, Math.max(1.3, num(p.ease, 2.5))),
    reps: Math.max(0, Math.floor(num(p.reps))),
    lapses: Math.max(0, Math.floor(num(p.lapses))),
    lastResult: ['good', 'hint', 'fail'].includes(p.lastResult) ? p.lastResult : null,
    updatedAt: num(p.updatedAt, Date.now()),
  };
}

export function exportBackup(store, extra = {}) {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    games: Object.values(store.games()),
    puzzles: Object.values(store.puzzles()),
    colors: store.colors(),
    ...extra,
  };
}

/** Throws a readable Error on bad input. `mode`: 'merge' keeps what's newer, 'replace' wipes first. */
export function importBackup(store, input, { mode = 'merge' } = {}) {
  let data = input;
  if (typeof input === 'string') {
    if (input.length > MAX_BYTES) throw new Error('That backup file is too large.');
    try {
      data = JSON.parse(input);
    } catch {
      throw new Error('That file is not valid JSON.');
    }
  }
  if (!data || data.app !== BACKUP_APP) throw new Error('That file is not a Chess Coach backup.');
  if (data.version !== BACKUP_VERSION) throw new Error(`Unsupported backup version (${data.version}).`);

  const games = (Array.isArray(data.games) ? data.games : []).slice(0, 2000).map(cleanGame).filter(Boolean);
  const puzzles = (Array.isArray(data.puzzles) ? data.puzzles : []).slice(0, 5000).map(cleanPuzzle).filter(Boolean);
  const skipped = (data.games?.length ?? 0) + (data.puzzles?.length ?? 0) - games.length - puzzles.length;

  const gameMap = mode === 'replace' ? {} : store.games();
  const puzzleMap = mode === 'replace' ? {} : store.puzzles();
  let addedGames = 0;
  let addedPuzzles = 0;
  for (const g of games) {
    if (!gameMap[g.id] || gameMap[g.id].analysedAt < g.analysedAt) {
      if (!gameMap[g.id]) addedGames++;
      gameMap[g.id] = g;
    }
  }
  for (const p of puzzles) {
    if (!puzzleMap[p.id] || puzzleMap[p.id].updatedAt < p.updatedAt) {
      if (!puzzleMap[p.id]) addedPuzzles++;
      puzzleMap[p.id] = p;
    }
  }
  const colors = mode === 'replace' ? {} : store.colors();
  for (const [k, v] of Object.entries(data.colors && typeof data.colors === 'object' ? data.colors : {})) {
    if ((v === 'w' || v === 'b') && k.length < 80 && Object.keys(colors).length < 3000) colors[k] = v;
  }
  store.saveGames(gameMap);
  store.savePuzzles(puzzleMap);
  store.saveColors(colors);
  return { games: addedGames, puzzles: addedPuzzles, skipped, totalGames: Object.keys(gameMap).length, totalPuzzles: Object.keys(puzzleMap).length };
}
