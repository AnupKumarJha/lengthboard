// SPDX-License-Identifier: GPL-3.0-or-later
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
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
