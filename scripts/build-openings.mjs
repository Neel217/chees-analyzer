// Builds src/data/openings.json from the Lichess chess-openings dataset (CC0,
// https://github.com/lichess-org/chess-openings). The .tsv files live in
// scripts/_openings. Output maps "<placement> <turn> <castling>" -> [eco, name, transit(0|1), lineCount].
//
// Every named line is stored, AND every position passed through on the way to it
// (flagged with a trailing 1 and the name of the closest named ancestor), so a
// game that follows theory move-by-move never "leaves book" on an unnamed
// intermediate position.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const here = dirname(fileURLToPath(import.meta.url));
const lines = [];

for (const letter of ['a', 'b', 'c', 'd', 'e']) {
  const rows = readFileSync(join(here, '_openings', `${letter}.tsv`), 'utf8').split(/\r?\n/).slice(1);
  for (const row of rows) {
    if (!row.trim()) continue;
    const [eco, name, pgn] = row.split('\t');
    const chess = new Chess();
    try {
      chess.loadPgn(pgn);
    } catch {
      console.warn('skip (bad pgn):', eco, name);
      continue;
    }
    const keys = chess.history({ verbose: true }).map((m) => m.after.split(' ').slice(0, 3).join(' '));
    lines.push({ eco, name, keys });
  }
}

const out = {};
// Pass 1: named positions (the longest line wins if two lines transpose).
for (const { eco, name, keys } of lines) out[keys.at(-1)] = [eco, name, 0];

// Pass 2: intermediate positions inherit the closest named ancestor.
let prefixCount = 0;
for (const { eco, name, keys } of lines) {
  let current = null;
  for (const key of keys) {
    const entry = out[key];
    if (entry && entry[2] === 0) current = entry;
    else if (!entry) {
      out[key] = current ? [current[0], current[1], 1] : [eco, name, 1];
      prefixCount++;
    }
  }
}

// Pass 3: popularity proxy = how many dataset lines run through each position (used to rank "theory continues with ...").
const through = {};
for (const { keys } of lines) for (const key of new Set(keys)) through[key] = (through[key] ?? 0) + 1;
for (const [key, entry] of Object.entries(out)) entry[3] = through[key] ?? 1;

const target = join(here, '..', 'src', 'data', 'openings.json');
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, JSON.stringify(out));
console.log(`openings.json: ${lines.length} named lines + ${prefixCount} transit positions = ${Object.keys(out).length} positions`);
