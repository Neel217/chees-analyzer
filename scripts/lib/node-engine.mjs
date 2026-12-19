// Runs the same Stockfish WASM build in Node (as a child process speaking UCI),
// so the analysis pipeline can be exercised from the CLI and the test-suite.
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { UciEngine } from '../../src/engine/uci-client.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** @param {'single'|'multi'} variant  the single-threaded or the multi-threaded "lite" build */
export function findEngineScript(variant = 'single') {
  const dir = join(root, 'node_modules', 'stockfish', 'src');
  const re = variant === 'multi' ? /^stockfish-[\d.]+-lite-[0-9a-f]+\.js$/ : /^stockfish-.*-lite-single-[0-9a-f]+\.js$/;
  const js = readdirSync(dir).find((f) => re.test(f));
  if (!js) throw new Error(`Stockfish ${variant}-threaded build not found - run npm install`);
  return join(dir, js);
}

export function createNodeTransport(variant = 'single') {
  const child = spawn(process.execPath, [findEngineScript(variant)], { stdio: ['pipe', 'pipe', 'inherit'] });
  const handlers = [];
  createInterface({ input: child.stdout }).on('line', (line) => handlers.forEach((h) => h(line)));
  return {
    send: (line) => child.stdin.write(line + '\n'),
    onMessage: (cb) => handlers.push(cb),
    terminate: () => child.kill(),
  };
}

export async function startNodeEngine({ multiPv = 3, hashMb = 32, threads = 1, variant = 'single' } = {}) {
  const engine = new UciEngine(createNodeTransport(variant));
  await engine.init({ multiPv, hashMb, threads });
  return engine;
}
