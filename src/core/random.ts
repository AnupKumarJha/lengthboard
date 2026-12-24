// SPDX-License-Identifier: GPL-3.0-or-later
/** Repeatable luck: the same seed always gives the same numbers, so a slip or an experiment can be printed twice. */

/** Numbers from 0 up to 1. Tommy Ettinger's mulberry32, public domain. */
export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Normal draws with mean 0 and spread 1 (Box-Muller, cosine branch). */
export function normalFrom(uniform: () => number): () => number {
  return () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
}

/** Puts a list in random order, in place. */
export function shuffle<T>(list: T[], uniform: () => number): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(uniform() * (i + 1));
    [list[i], list[j]] = [list[j] as T, list[i] as T];
  }
  return list;
}
