// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The distributions the checks need. Series and continued fractions follow Abramowitz and Stegun, Handbook of Mathematical
 * Functions (1964), 6.5.29, 6.5.31 and 26.5.8; log-gamma uses Lanczos' approximation (g = 7, 9 terms).
 */

const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

export function logGamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const y = x - 1;
  const t = y + 7.5;
  let sum = LANCZOS[0] as number;
  for (let i = 1; i < LANCZOS.length; i++) sum += (LANCZOS[i] as number) / (y + i);
  return 0.5 * Math.log(2 * Math.PI) + (y + 0.5) * Math.log(t) - t + Math.log(sum);
}

const TINY = 1e-300;
const away = (x: number) => (Math.abs(x) < TINY ? TINY : x);

/** Lower and upper tails of the gamma distribution. The smaller tail is computed directly, so it keeps its digits. */
function gammaTails(a: number, x: number): { lower: number; upper: number } {
  if (x <= 0) return { lower: 0, upper: 1 };
  const front = Math.exp(a * Math.log(x) - x - logGamma(a));
  if (x < a + 1) {
    let term = 1 / a;
    let sum = term;
    for (let k = 1; k < 10_000 && term > sum * 1e-17; k++) {
      term *= x / (a + k);
      sum += term;
    }
    const lower = Math.min(1, front * sum);
    return { lower, upper: 1 - lower };
  }
  let b = x + 1 - a;
  let c = 1 / TINY;
  let d = 1 / b;
  let h = d;
  for (let k = 1; k < 10_000; k++) {
    const n = -k * (k - a);
    b += 2;
    d = 1 / away(n * d + b);
    c = away(b + n / c);
    const change = d * c;
    h *= change;
    if (Math.abs(change - 1) < 1e-16) break;
  }
  const upper = Math.min(1, front * h);
  return { lower: 1 - upper, upper };
}

/** Probability of a chi-square value of `x` or more. */
export const chi2Upper = (x: number, df: number): number => gammaTails(df / 2, x / 2).upper;
/** Probability of a chi-square value of `x` or less. */
export const chi2Lower = (x: number, df: number): number => gammaTails(df / 2, x / 2).lower;

/** Probability below `z` in a normal distribution with mean 0 and standard deviation 1. */
export function normalCdf(z: number): number {
  const tail = 0.5 * gammaTails(0.5, (z * z) / 2).upper;
  return z > 0 ? 1 - tail : tail;
}

function betaFraction(a: number, b: number, x: number): number {
  let c = 1;
  let d = 1 / away(1 - ((a + b) * x) / (a + 1));
  let h = d;
  for (let m = 1; m < 10_000; m++) {
    const even = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    d = 1 / away(1 + even * d);
    c = away(1 + even / c);
    h *= d * c;
    const odd = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 / away(1 + odd * d);
    c = away(1 + odd / c);
    const change = d * c;
    h *= change;
    if (Math.abs(change - 1) < 1e-16) break;
  }
  return h;
}

/** The regularised incomplete beta function I_x(a, b). */
export function betaLower(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2)
    ? (front * betaFraction(a, b, x)) / a
    : 1 - (front * betaFraction(b, a, 1 - x)) / b;
}

/** Probability below `t` in Student's distribution. */
export function tCdf(t: number, df: number): number {
  const tail = 0.5 * betaLower(df / 2, 0.5, df / (df + t * t));
  return t > 0 ? 1 - tail : tail;
}

const quantiles = new Map<string, number>();

/** The value of Student's t with probability `p` below it. */
export function tQuantile(p: number, df: number): number {
  if (!(p > 0 && p < 1) || !(df > 0)) throw new RangeError('tQuantile needs 0 < p < 1 and df > 0');
  if (p === 0.5) return 0;
  if (p < 0.5) return -tQuantile(1 - p, df);
  const key = `${p}/${df}`;
  const known = quantiles.get(key);
  if (known !== undefined) return known;
  let low = 0;
  let high = 1;
  while (tCdf(high, df) < p) high *= 2;
  for (;;) {
    const mid = (low + high) / 2;
    // Halve until no double lies between the two ends.
    if (mid <= low || mid >= high) break;
    if (tCdf(mid, df) < p) low = mid;
    else high = mid;
  }
  quantiles.set(key, high);
  return high;
}

const binomialTerm = (k: number, n: number, p: number): number =>
  Math.exp(
    logGamma(n + 1) - logGamma(k + 1) - logGamma(n - k + 1) + k * Math.log(p) + (n - k) * Math.log(1 - p),
  );

/** Probability of `x` or more out of `n` when each has probability `p`, 0 < p < 1. */
export function binomialUpper(x: number, n: number, p: number): number {
  if (x <= 0) return 1;
  let sum = 0;
  for (let k = n; k >= x; k--) sum += binomialTerm(k, n, p);
  return Math.min(1, sum);
}

/** The smallest count that is reached or stayed under with probability `p` or more, out of `n` with share `share`. */
export function binomialQuantile(p: number, n: number, share: number): number {
  let sum = 0;
  for (let k = 0; k < n; k++) {
    sum += binomialTerm(k, n, share);
    if (sum >= p) return k;
  }
  return n;
}

/** Holm's adjustment: the p values to read when many tests are looked at together. Same order as given. */
export function holm(p: readonly number[]): number[] {
  const order = p.map((_, i) => i).sort((a, b) => (p[a] as number) - (p[b] as number));
  const out = new Array<number>(p.length);
  let running = 0;
  order.forEach((i, rank) => {
    running = Math.max(running, Math.min(1, (p[i] as number) * (p.length - rank)));
    out[i] = running;
  });
  return out;
}

export interface Moments {
  n: number;
  mean: number;
  /** Divided by n - 1. */
  sd: number;
  skew: number;
  /** 0 for a normal distribution; add 3 for the raw value. */
  excessKurtosis: number;
}

/**
 * Mean, spread and shape. `null` with fewer than four values or no spread at all.
 * Skewness and kurtosis are the estimators of R package nipnTK, `R/skewKurt.R`.
 */
export function moments(values: readonly number[]): Moments | null {
  const n = values.length;
  if (n < 4) return null;
  let mean = 0;
  for (const v of values) mean += v;
  mean /= n;
  let d2 = 0;
  let d3 = 0;
  let d4 = 0;
  for (const v of values) {
    const d = v - mean;
    d2 += d * d;
    d3 += d * d * d;
    d4 += d * d * d * d;
  }
  // Equal values can leave a spread of rounding noise, never more than this.
  if (d2 <= n * (Math.abs(mean) * 1e-14) ** 2) return null;
  return {
    n,
    mean,
    sd: Math.sqrt(d2 / (n - 1)),
    skew: (Math.sqrt(n) * d3) / d2 ** 1.5,
    excessKurtosis: (n * d4) / (d2 * d2) - 3,
  };
}

/** Standard error of the skewness of `n` values from a normal distribution. */
export const skewStandardError = (n: number): number =>
  Math.sqrt((6 * n * (n - 1)) / ((n - 2) * (n + 1) * (n + 3)));

/** Chi-square of counts against expected counts. */
export function chi2Of(observed: readonly number[], expected: readonly number[]): number {
  return observed.reduce((sum, o, i) => {
    const e = expected[i] as number;
    return sum + (o - e) ** 2 / e;
  }, 0);
}
