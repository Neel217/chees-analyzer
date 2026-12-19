import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { engineDirName } from './scripts/engine-version.mjs';

export default defineConfig({
  // '/' for the bundled server; the GitHub Pages workflow sets VITE_BASE=/<repo>/ (the hash router needs no rewrites).
  base: process.env.VITE_BASE || '/',
  plugins: [react()],
  define: { __ENGINE_DIR__: JSON.stringify(engineDirName()) },
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:3000' },
    // Same isolation headers as production so the multi-threaded engine can be exercised in dev.
    headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
    chunkSizeWarningLimit: 1100,
  },
  test: {
    include: ['tests/**/*.test.{js,jsx}'],
    testTimeout: 30000,
  },
});
