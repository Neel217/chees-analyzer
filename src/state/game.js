// The loaded game and its analysis - shared by every page, so navigating between pages keeps your game.
import { DEPTH_PRESETS, analyzeGame, analyzeMoves, deserializePositions, serializePositions, summarize } from '../core/analyze.js';
import { firstGameOf, parseGame, uciOf } from '../core/game.js';
import { buildCoachPacket } from '../core/packet.js';
import { buildTakeaways } from '../core/takeaways.js';
import { engineService, trainingStore } from '../react/services.js';
import { hash, storage } from '../storage.js';
import { buildGameRecord, buildPuzzles, detectUserColor } from '../training/record.js';
import { engineStore } from './engine.js';
import { settingsStore } from './settings.js';
import { createStore } from './store.js';
import { toast } from './toast.js';

const MAX_CACHED_ANALYSES = 30;

export const gameStore = createStore({
  game: null,
  gameId: null,
  title: '',
  source: null,
  positions: [],
  moves: [],
  summary: null,
  openings: null,
  ply: 0,
  status: 'idle', // idle | running | done | error
  error: '',
  analyzed: 0,
  orientation: 'white',
  override: null, // explicit "I played as"
  saved: null,
  takeaways: null,
});

let openingsPromise = null;
export const loadOpenings = () => (openingsPromise ??= import('../data/openings.json').then((m) => m.default).catch(() => null));

let token = 0;
let abort = null;
let run = Promise.resolve();

// ------------------------------------------------------------------ helpers
export function userNames() {
  return [storage.get('user:chesscom', ''), storage.get('user:lichess', '')].filter(Boolean);
}

/** Which side the user played: explicit choice > saved choice > matches an account name. */
export function userColor(s = gameStore.get()) {
  if (!s.game) return null;
  if (s.override) return s.override;
  return detectUserColor(s.game.headers, userNames());
}

function computeTakeaways(s = gameStore.get()) {
  return s.status === 'done' && s.summary ? buildTakeaways({ game: s.game, moves: s.moves, positions: s.positions, summary: s.summary, userColor: userColor(s), title: s.title }) : null;
}

const cacheKeyFor = (game, preset) => `an:${hash(game.startFen + game.moves.map(uciOf).join(''))}:${DEPTH_PRESETS[preset].depth}`;

function rememberAnalysis(key, positions) {
  if (!storage.set(key, serializePositions(positions))) return;
  const index = storage.get('an-index', []).filter((k) => k !== key);
  index.push(key);
  while (index.length > MAX_CACHED_ANALYSES) storage.remove(index.shift());
  storage.set('an-index', index);
}

export function clearSavedAnalyses() {
  for (const k of storage.get('an-index', [])) storage.remove(k);
  storage.remove('an-index');
}

// ------------------------------------------------------------------ simple actions
export function setPly(target) {
  const s = gameStore.get();
  if (!s.game) return;
  const ply = Math.min(s.game.moves.length, Math.max(0, target));
  if (ply !== s.ply) gameStore.set({ ply });
}

export function flipBoard() {
  gameStore.set((s) => ({ orientation: s.orientation === 'white' ? 'black' : 'white' }));
}

function recompute() {
  const s = gameStore.get();
  const moves = analyzeMoves(s.game, s.positions, { openings: s.openings, userColor: userColor(s) });
  const summary = summarize(moves);
  gameStore.set({ moves, summary });
  gameStore.set({ takeaways: computeTakeaways() });
}

export function setOverride(color) {
  const s = gameStore.get();
  trainingStore.setColor(s.gameId, color);
  gameStore.set({ override: color, saved: null });
  if (s.status === 'done') recompute();
}

/** Store the game's stats and the user's mistakes (when we know which side they played). */
export function recordGame({ announce = false } = {}) {
  const s = gameStore.get();
  const color = userColor(s);
  if (!color || s.status !== 'done' || s.source === 'famous' || !s.summary) {
    if (announce) toast('Choose which side you played first.');
    return;
  }
  const preset = DEPTH_PRESETS[settingsStore.get().preset];
  trainingStore.upsertGame(buildGameRecord({ id: s.gameId, title: s.title, source: s.source, game: s.game, moves: s.moves, summary: s.summary, userColor: color, depth: preset.depth }));
  const added = trainingStore.addPuzzles(buildPuzzles({ gameId: s.gameId, title: s.title, moves: s.moves, positions: s.positions, userColor: color }));
  gameStore.set({ saved: { puzzles: added } });
  if (added || announce) toast(added ? `Saved ${added} mistake${added === 1 ? '' : 's'} to your trainer.` : 'Already saved - nothing new to add.');
}

export function buildPacket() {
  const s = gameStore.get();
  if (!s.game || s.status !== 'done' || !s.summary) return null;
  return buildCoachPacket({
    game: s.game,
    positions: s.positions,
    moves: s.moves,
    summary: s.summary,
    engine: { name: engineStore.get().label, depth: DEPTH_PRESETS[settingsStore.get().preset].depth },
    userColor: userColor(s),
    title: s.title,
    source: s.source,
  });
}

// ------------------------------------------------------------------ loading + analysis
/** @param {{pgn: string, title?: string, source?: string, id?: string|null, userColor?: 'w'|'b'}} p */
export async function loadGame({ pgn, title, source, id, userColor: forcedColor }) {
  let game;
  try {
    const { pgn: first, count } = firstGameOf(pgn);
    game = parseGame(first);
    if (count > 1) toast(`That file contains ${count} games - analysing the first one.`);
  } catch (err) {
    toast(err.message);
    return false;
  }
  const gameId = id ?? `pgn:${hash(game.startFen + game.moves.map(uciOf).join(''))}`;
  if (forcedColor) trainingStore.setColor(gameId, forcedColor);
  const override = trainingStore.colors()[gameId] ?? null;
  gameStore.set({
    game,
    gameId,
    title: title ?? '',
    source: source ?? null,
    positions: [],
    moves: [],
    summary: null,
    ply: 0,
    status: 'idle',
    error: '',
    analyzed: 0,
    saved: null,
    takeaways: null,
    override,
  });
  // Orient the board toward the user's own side when we can tell who they are.
  const mine = userColor();
  gameStore.set({ orientation: mine === 'b' || (source === 'famous' && game.result === '0-1') ? 'black' : 'white' });
  startAnalysis();
  return true;
}

function finish(key, fromCache) {
  gameStore.set((s) => ({ analyzed: s.game.fens.length, status: 'done' }));
  if (gameStore.get().openings) recompute();
  else gameStore.set({ takeaways: computeTakeaways() });
  if (!fromCache) rememberAnalysis(key, gameStore.get().positions);
  recordGame();
}

export async function startAnalysis({ force = false } = {}) {
  const game = gameStore.get().game;
  if (!game) return;
  const my = ++token;
  abort?.abort();
  engineService.stop();
  await run.catch(() => {}); // let the aborted run unwind before we reuse the engine
  if (my !== token) return;

  const settings = settingsStore.get();
  const preset = DEPTH_PRESETS[settings.preset];
  const key = cacheKeyFor(game, settings.preset);
  const openings = await loadOpenings();
  gameStore.set({ openings });

  if (!force) {
    const cached = storage.get(key);
    if (cached) {
      try {
        const positions = deserializePositions(game, cached);
        const moves = analyzeMoves(game, positions, { openings, userColor: userColor() });
        gameStore.set({ positions, moves, summary: summarize(moves) });
        finish(key, true);
        return;
      } catch {
        storage.remove(key); // stale or corrupt cache entry
      }
    }
  }

  gameStore.set({ status: 'running', positions: [], moves: [], summary: null, analyzed: 0, error: '', takeaways: null });

  let engines;
  try {
    engines = await engineService.ready();
  } catch (err) {
    if (my !== token) return;
    gameStore.set({ status: 'error', error: err.message });
    return;
  }
  if (my !== token) return;

  const controller = new AbortController();
  abort = controller;
  const positions = [];
  const moves = [];
  let timer = null;
  let done = 0;
  const flush = () => {
    timer = null;
    if (my === token) gameStore.set({ positions: positions.slice(), moves: moves.slice(), analyzed: done });
  };

  run = (async () => {
    try {
      await Promise.all(engines.map((e) => e.newGame()));
      await analyzeGame(game, engines, {
        depth: preset.depth,
        movetime: preset.movetime,
        openings,
        userColor: userColor(),
        signal: controller.signal,
        onPosition: (i, p) => {
          positions[i] = p;
        },
        onMove: (i, m) => {
          moves[i] = m;
        },
        onProgress: ({ done: d }) => {
          done = d;
          if (my === token && !timer) timer = setTimeout(flush, 120);
        },
      });
      if (my !== token) return;
      clearTimeout(timer);
      gameStore.set({ positions: positions.slice(), moves: moves.slice(), summary: summarize(moves) });
      finish(key, false);
    } catch (err) {
      if (err?.name === 'AbortError' || my !== token) return;
      console.error(err);
      gameStore.set({ status: 'error', error: err.message || 'The engine stopped responding.' });
    }
  })();
  await run;
}
