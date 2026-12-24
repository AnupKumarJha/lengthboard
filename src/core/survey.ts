// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A share of children with its margin of error, for surveys with weights, strata and clusters.
 * Taylor linearisation for the ratio estimator, as in R package `survey` with `lonely.psu = "adjust"`, which WHO's `anthro`
 * uses. Children outside the group of interest stay in the design with a contribution of zero.
 */
import { tQuantile } from './stats.ts';

export interface Obs {
  /** 1 for a case, 0 for no case, `null` when it cannot be known. */
  x: number | null;
  weight: number;
  /** `null`: this child was picked alone. */
  cluster: string | null;
  stratum: string | null;
  /** False for children outside the group being estimated. */
  inDomain: boolean;
}

export interface Estimate {
  /** Children counted, without weights. */
  n: number;
  cases: number;
  /** 0 to 1. */
  rate: number;
  se: number;
  /** Clusters minus strata. */
  df: number;
  /** How many times more children a cluster survey needs for the same precision. */
  deff: number | null;
  /** 95% range that stays between 0 and 1. `null` without at least 1 degree of freedom, or when the rate is 0 or 1. */
  interval: [number, number] | null;
  /** The older linear 95% range. It can go below zero, and is not cut off there. */
  linear: [number, number] | null;
  /** With no cases at all: the rate that would still leave a 2.5% chance of seeing none, if cases do not cluster. */
  upperIfNone: number | null;
}

/** Variance of a total from the sums per cluster, stratum by stratum. */
function varianceOfTotal(strata: ReadonlyMap<string, ReadonlyMap<string, number>>): number {
  const all = [...strata.values()].flatMap((s) => [...s.values()]);
  const grand = all.reduce((a, b) => a + b, 0) / all.length;
  let v = 0;
  for (const s of strata.values()) {
    const totals = [...s.values()];
    const k = totals.length;
    // A stratum with one cluster has no spread of its own, so its distance from the overall mean stands in.
    const centre = k === 1 ? grand : totals.reduce((a, b) => a + b, 0) / k;
    const squares = totals.reduce((a, t) => a + (t - centre) ** 2, 0);
    v += k === 1 ? squares : (k / (k - 1)) * squares;
  }
  return v;
}

/** `null` when nobody can be counted. */
export function estimate(rows: readonly Obs[]): Estimate | null {
  let weights = 0;
  let weighted = 0;
  let n = 0;
  let cases = 0;
  for (const r of rows) {
    if (!(r.weight >= 0)) throw new RangeError('A sampling weight must be zero or more');
    if (!r.inDomain || r.x === null) continue;
    weights += r.weight;
    weighted += r.weight * r.x;
    n++;
    cases += r.x;
  }
  if (n === 0 || weights === 0) return null;
  const rate = weighted / weights;

  const strata = new Map<string, Map<string, number>>();
  rows.forEach((r, i) => {
    const s = r.stratum ?? '';
    const c = r.cluster === null ? `alone ${i}` : `cluster ${r.cluster}`;
    let clusters = strata.get(s);
    if (!clusters) {
      clusters = new Map();
      strata.set(s, clusters);
    }
    const share = r.inDomain && r.x !== null ? (r.weight * (r.x - rate)) / weights : 0;
    clusters.set(c, (clusters.get(c) ?? 0) + share);
  });

  const variance = varianceOfTotal(strata);
  const se = Math.sqrt(variance);
  let clusters = 0;
  for (const s of strata.values()) clusters += s.size;
  const df = clusters - strata.size;
  const certain = rate <= 0 || rate >= 1;
  const out: Estimate = {
    n,
    cases,
    rate,
    se,
    df,
    deff: certain || n < 2 || df < 1 ? null : variance / ((rate * (1 - rate)) / (n - 1)),
    interval: null,
    linear: null,
    upperIfNone: cases === 0 ? 1 - 0.025 ** (1 / n) : null,
  };
  if (df < 1 || certain) return out;
  const t = tQuantile(0.975, df);
  out.linear = [rate - t * se, rate + t * se];
  const centre = Math.log(rate / (1 - rate));
  const step = (t * se) / (rate * (1 - rate));
  const back = (g: number) => 1 / (1 + Math.exp(-g));
  out.interval = [back(centre - step), back(centre + step)];
  return out;
}
