// SPDX-License-Identifier: GPL-3.0-or-later
/** Limits beyond which a z-score is taken for a mistake. Two rules are in use, and they answer different questions. */
import type { IndexKey, LimitRule, Scored } from './types.ts';

export interface Limits {
  rule: LimitRule;
  /** A score below `low` or above `high` is beyond the limits. An index without limits is absent. */
  low: Partial<Record<IndexKey, number>>;
  high: Partial<Record<IndexKey, number>>;
}

/** The three indices the survey-average limits apply to. */
export const LIMITED: readonly ('haz' | 'waz' | 'whz')[] = ['haz', 'waz', 'whz'];

/** The WHO rule, as in the R package `anthro`. Arm circumference is judged in millimetres and has no limits here. */
export function fixedLimits(): Limits {
  return {
    rule: 'fixed',
    low: { haz: -6, waz: -6, whz: -5, bmiz: -5 },
    high: { haz: 6, waz: 5, whz: 5, bmiz: 5 },
  };
}

/**
 * The SMART rule: `width` either side of the plain mean of every score in this survey, taken once, before anything is
 * left out. Source: SMART plausibility guide, October 2015, pp. 7-9.
 */
export function surveyLimits(children: readonly Scored[], width = 3): Limits {
  if (!(width >= 3 && width <= 3.5))
    throw new RangeError('The width of the limits must be between 3.0 and 3.5');
  const out: Limits = { rule: 'survey', low: {}, high: {} };
  for (const index of LIMITED) {
    let sum = 0;
    let n = 0;
    for (const { z } of children) {
      const v = z[index];
      if (v === null) continue;
      sum += v;
      n++;
    }
    if (n === 0) continue;
    out.low[index] = sum / n - width;
    out.high[index] = sum / n + width;
  }
  return out;
}

/** True when a score lies outside its limits. A missing score is not beyond anything. */
export function beyond(z: number | null, index: IndexKey, limits: Limits): boolean {
  if (z === null) return false;
  const low = limits.low[index];
  const high = limits.high[index];
  return (low !== undefined && z < low) || (high !== undefined && z > high);
}

/** Every score of one index that is known and within the limits. */
export function within(children: readonly Scored[], index: IndexKey, limits: Limits): number[] {
  const out: number[] = [];
  for (const { z } of children) {
    const v = z[index];
    if (v !== null && !beyond(v, index, limits)) out.push(v);
  }
  return out;
}

/**
 * Limits around the average can sit so high that every wasted child falls outside them. The rate is then zero because of
 * the rule, not because of the children, and the report has to say so.
 */
export function blindSpot(limits: Limits): { wastingImpossible: boolean; severeImpossible: boolean } {
  const low = limits.low.whz ?? Number.NEGATIVE_INFINITY;
  return { wastingImpossible: low >= -2, severeImpossible: low >= -3 };
}
