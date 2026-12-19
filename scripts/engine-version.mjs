// Engine files live in a versioned folder (public/engine/<stockfish version>-r<REV>/) so they can be cached
// forever. Bump ENGINE_REV whenever the way the files are served changes (e.g. new COOP/COEP headers), which
// forces browsers to fetch fresh copies instead of reusing cached responses that lack the new headers.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ENGINE_REV = 2;

export function engineDirName() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  let version = 'dev';
  try {
    version = JSON.parse(readFileSync(join(root, 'node_modules', 'stockfish', 'package.json'), 'utf8')).version;
  } catch {
    /* stockfish not installed yet */
  }
  return `${version}-r${ENGINE_REV}`;
}
