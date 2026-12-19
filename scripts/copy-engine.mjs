// Copies the Stockfish "lite" WASM builds (single-threaded + multi-threaded) out of
// node_modules into public/engine so Vite serves them as static assets.
//
// The single-threaded build is chosen on purpose: it needs no COOP/COEP headers
// (so it works behind any CDN / iframe / mobile browser) and is ~7 MB.
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { engineDirName } from './engine-version.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'node_modules', 'stockfish', 'src');
const outDir = join(root, 'public', 'engine', engineDirName());

if (!existsSync(srcDir)) {
  console.warn('[copy-engine] stockfish package not installed yet - skipping.');
  process.exit(0);
}

const files = readdirSync(srcDir);
const js = files.find((f) => /^stockfish-.*-lite-single-[0-9a-f]+\.js$/.test(f));
const wasm = files.find((f) => /^stockfish-.*-lite-single-[0-9a-f]+\.wasm$/.test(f));
// The multi-threaded "lite" build (needs SharedArrayBuffer => cross-origin isolation headers).
const mtJs = files.find((f) => /^stockfish-[\d.]+-lite-[0-9a-f]+\.js$/.test(f));
const mtWasm = files.find((f) => /^stockfish-[\d.]+-lite-[0-9a-f]+\.wasm$/.test(f));
if (!js || !wasm) {
  console.error('[copy-engine] could not find the lite-single Stockfish build in', srcDir);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
// Remove engine folders from older revisions (and the pre-versioned flat layout).
const engineRoot = join(root, 'public', 'engine');
for (const name of readdirSync(engineRoot)) {
  if (name !== engineDirName()) rmSync(join(engineRoot, name), { recursive: true, force: true });
}
// The engine resolves "<name>.wasm" next to "<name>.js", so both are renamed together.
copyFileSync(join(srcDir, js), join(outDir, 'stockfish.js'));
copyFileSync(join(srcDir, wasm), join(outDir, 'stockfish.wasm'));
if (mtJs && mtWasm) {
  copyFileSync(join(srcDir, mtJs), join(outDir, 'stockfish-mt.js'));
  copyFileSync(join(srcDir, mtWasm), join(outDir, 'stockfish-mt.wasm'));
  console.log(`[copy-engine] ${mtJs} -> public/engine/<version>/stockfish-mt.js (+ .wasm)`);
} else console.warn('[copy-engine] multi-threaded build not found; only the single-threaded engine will be available.');
const license = join(root, 'node_modules', 'stockfish', 'Copying.txt');
if (existsSync(license)) copyFileSync(license, join(outDir, 'COPYING.txt'));
console.log(`[copy-engine] ${js} -> public/engine/<version>/stockfish.js (+ .wasm)`);
