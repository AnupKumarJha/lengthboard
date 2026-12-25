// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // The site conveys GPL code, so a copy of the licence travels with it and is kept for offline use.
  plugins: [
    {
      name: 'licence-text',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'licence.txt', source: readFileSync('LICENSE', 'utf8') });
      },
    },
  ],
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, 'index.html'),
        planner: resolve(import.meta.dirname, 'planner.html'),
        method: resolve(import.meta.dirname, 'method.html'),
        proof: resolve(import.meta.dirname, 'proof.html'),
        notfound: resolve(import.meta.dirname, '404.html'),
      },
    },
  },
  test: { include: ['tests/**/*.test.ts'], environment: 'node', pool: 'threads', maxWorkers: 2 },
} as import('vite').UserConfig);
