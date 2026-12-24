// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The ten checks with points, and the same data without points.
 * Points, limits and formulas: SMART plausibility guide, October 2015 (summary table on PDF p. 6).
 * The view without points: annex of the quick guide of WHO's Anthro Survey Analyser, PDF pp. 63-64.
 */
import { type DigitTest, evenOnly, finerThanTenths, lastDigits } from './digits.ts';
import { beyond, fixedLimits, LIMITED, surveyLimits, within } from './limits.ts';
import { chi2Of, chi2Upper, type Moments, moments, normalCdf } from './stats.ts';
import type { IndexKey, Scored } from './types.ts';
import { clusterName } from './types.ts';

export type CheckKey =
  | 'flagged'
  | 'sexRatio'
  | 'ageRatio'
  | 'digitsWeight'
  | 'digitsHeight'
  | 'digitsMuac'
  | 'spread'
  | 'skew'
  | 'kurtosis'
  | 'clumping';

/** `no-column`: nothing was measured. `too-few`: under four values. `no-clusters`: fewer than two. `no-cases`: nobody wasted. */
export type NotRunReason = 'no-column' | 'too-few' | 'no-clusters' | 'no-cases';

export interface CheckResult {
  key: CheckKey;
  /** Percent beyond the limits, boys per girl, younger per older, digit score, SD, skewness, excess kurtosis, index of dispersion. */
  value: number | null;
  p: number | null;
  points: number | null;
  notRun: NotRunReason | null;
  /** How many children (or, for `clumping`, clusters) the value rests on. */
  n: number;
  /** The two counts behind a ratio: boys and girls, or 6-29 and 30-59 months. Beyond and known for `flagged`. */
  counts: [number, number] | null;
  /** `even-only`: the tape shows even numbers only. `mixed-precision`: a tenth or more of the weights have two decimals. */
  note: 'even-only' | 'mixed-precision' | null;
}

export type Band = 'excellent' | 'good' | 'acceptable' | 'problematic';

export interface TenChecks {
  results: CheckResult[];
  /** Sum of the points, or `null` under 100 children. */
  total: number | null;
  band: Band | null;
  /** How many of the ten could be run. */
  ran: number;
  children: number;
}

/** Below this many children the total says more about luck than about measuring. Our choice. */
export const FEWEST_FOR_TOTAL = 100;

/** The guide's expected ratio of children aged 6-29 months to children aged 30-59 months. */
export const YOUNGER_TO_OLDER = 0.85;

const fromP = (p: number) => (p > 0.1 ? 0 : p > 0.05 ? 2 : p > 0.001 ? 4 : 10);
const fromShape = (x: number) => {
  const size = Math.abs(x);
  return size < 0.2 ? 0 : size < 0.4 ? 1 : size < 0.6 ? 3 : 5;
};
const between = (x: number, low: number, high: number) => x > low && x < high;

/** The points for one value, as in the guide's summary table. For the three p-value checks, give the p value. */
export function pointsFor(key: CheckKey, value: number): number {
  switch (key) {
    case 'flagged':
      return value <= 2.5 ? 0 : value <= 5 ? 5 : value <= 7.5 ? 10 : 20;
    case 'sexRatio':
    case 'ageRatio':
      return fromP(value);
    case 'digitsWeight':
    case 'digitsHeight':
    case 'digitsMuac': {
      // The guide's bands are whole numbers (0-7, 8-12, 13-20), so the score is rounded before it is banded.
      const score = Math.round(value);
      return score <= 7 ? 0 : score <= 12 ? 2 : score <= 20 ? 4 : 10;
    }
    case 'spread':
      return between(value, 0.9, 1.1)
        ? 0
        : between(value, 0.85, 1.15)
          ? 5
          : between(value, 0.8, 1.2)
            ? 10
            : 20;
    case 'skew':
    case 'kurtosis':
      return fromShape(value);
    case 'clumping':
      return value > 0.05 ? 0 : value > 0.01 ? 1 : value > 0.001 ? 3 : 5;
  }
}

/** The guide prints ">25" in its table and "25 or higher" in its version history. We use 25 or more. */
export const bandFor = (total: number): Band =>
  total < 10 ? 'excellent' : total < 15 ? 'good' : total < 25 ? 'acceptable' : 'problematic';

/** Chi-square test (1 df) of two counts against an expected share for the first. */
export function twoGroupTest(
  a: number,
  b: number,
  expectedShareA: number,
  options: { continuity?: boolean } = {},
): { chi2: number; p: number } {
  const n = a + b;
  const gap = Math.abs(a - n * expectedShareA);
  const shrunk = gap - (options.continuity ? Math.min(0.5, gap) : 0);
  const chi2 = shrunk ** 2 / (n * expectedShareA * (1 - expectedShareA));
  return { chi2, p: chi2Upper(chi2, 1) };
}

/** Children expected in each age band of the guide (PDF p. 13), whose shares fall slowly because some children die. */
const AGE_SHARES: readonly [string, number][] = [
  ['6-17', 12],
  ['18-29', 11.7],
  ['30-41', 11.34],
  ['42-53', 11.16],
  ['54-59', 5.52],
];
const ALL_SHARES = AGE_SHARES.reduce((sum, [, share]) => sum + share, 0);

export const expectedAges = (total: number): { band: string; expected: number }[] =>
  AGE_SHARES.map(([band, share]) => ({ band, expected: (total * share) / ALL_SHARES }));

/** Tests the five age bands of `expectedAges` together (4 degrees of freedom). */
export function ageGroupTest(counts: readonly number[]): { chi2: number; df: number; p: number } {
  if (counts.length !== AGE_SHARES.length) throw new RangeError('ageGroupTest needs the five age bands');
  const total = counts.reduce((a, b) => a + b, 0);
  const chi2 = chi2Of(
    counts,
    expectedAges(total).map((e) => e.expected),
  );
  const df = counts.length - 1;
  return { chi2, df, p: chi2Upper(chi2, df) };
}

/** Index of dispersion: variance over mean of the cases per cluster, 1 if cases fall at random. */
export function dispersion(casesPerCluster: readonly number[]): { id: number; p: number } {
  const k = casesPerCluster.length;
  const mean = casesPerCluster.reduce((a, b) => a + b, 0) / k;
  const variance = casesPerCluster.reduce((a, c) => a + (c - mean) ** 2, 0) / (k - 1);
  const id = variance / mean;
  return { id, p: dispersionP(id, k) };
}

/** Probability of an index of dispersion this high or higher when cases fall at random over `clusters` clusters. */
export const dispersionP = (id: number, clusters: number): number =>
  chi2Upper(id * (clusters - 1), clusters - 1);

/** Share below `cut` in a normal distribution with this mean and spread. */
export const rateFromSpread = (mean: number, sd: number, cut: number): number => normalCdf((cut - mean) / sd);

const blank = (key: CheckKey, notRun: NotRunReason | null = null): CheckResult => ({
  key,
  value: null,
  p: null,
  points: null,
  notRun,
  n: 0,
  counts: null,
  note: null,
});

function flagged(children: readonly Scored[], beyondCount: number): CheckResult {
  const known = children.filter((c) => c.z.whz !== null).length;
  if (known === 0) return blank('flagged', 'no-column');
  const value = (100 * beyondCount) / known;
  const points = pointsFor('flagged', value);
  return { ...blank('flagged'), value, points, n: known, counts: [beyondCount, known] };
}

function ratio(key: 'sexRatio' | 'ageRatio', a: number, b: number, shareA: number): CheckResult {
  const n = a + b;
  if (n === 0) return blank(key, 'no-column');
  const { p } = twoGroupTest(a, b, shareA);
  return { ...blank(key), value: b > 0 ? a / b : null, p, points: pointsFor(key, p), n, counts: [a, b] };
}

function digits(
  key: 'digitsWeight' | 'digitsHeight' | 'digitsMuac',
  children: readonly Scored[],
): CheckResult {
  const values = children.map((c) =>
    key === 'digitsWeight' ? c.kg : key === 'digitsHeight' ? c.cm : c.muacMm,
  );
  const t = lastDigits(values, key === 'digitsMuac' ? 'whole' : 'tenth');
  if (!t) return blank(key, 'no-column');
  const note =
    key === 'digitsMuac' && evenOnly(t)
      ? 'even-only'
      : key === 'digitsWeight' && finerThanTenths(values) >= 0.1
        ? 'mixed-precision'
        : null;
  return { ...blank(key), value: t.score, p: t.p, points: pointsFor(key, t.score), n: t.n, note };
}

function shape(key: 'spread' | 'skew' | 'kurtosis', values: number[]): CheckResult {
  // Identical values have a defined SD of zero even though their standardized moments are undefined.
  if (key === 'spread' && values.length >= 4 && values.every((x) => x === values[0]))
    return { ...blank(key), value: 0, points: pointsFor(key, 0), n: values.length };
  const m = moments(values);
  if (!m) return blank(key, values.length === 0 ? 'no-column' : 'too-few');
  const value = key === 'spread' ? m.sd : key === 'skew' ? m.skew : m.excessKurtosis;
  return { ...blank(key), value, points: pointsFor(key, value), n: m.n };
}

function clumping(kept: readonly Scored[]): CheckResult {
  if (kept.length === 0) return blank('clumping', 'no-column');
  const cases = casesPerCluster(kept);
  if (cases.size < 2) return blank('clumping', 'no-clusters');
  const counts = [...cases.values()];
  if (counts.every((c) => c === 0)) return { ...blank('clumping', 'no-cases'), n: cases.size };
  const { id, p } = dispersion(counts);
  return { ...blank('clumping'), value: id, p, points: pointsFor('clumping', p), n: cases.size };
}

/** Wasted children (weight-for-height below -2) in each cluster, also the clusters with none. */
export function casesPerCluster(children: readonly Scored[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of children) {
    if (c.cluster === null || c.z.whz === null) continue;
    const name = clusterName(c) as string;
    out.set(name, (out.get(name) ?? 0) + (c.z.whz < -2 ? 1 : 0));
  }
  return out;
}

/** The ten checks. Give the children who are in the analysis, aged 6 to 59 months in a SMART survey. */
export function tenChecks(
  children: readonly Scored[],
  options: { width?: number; ageRatio?: number } = {},
): TenChecks {
  const { width = 3, ageRatio = YOUNGER_TO_OLDER } = options;
  const limits = surveyLimits(children, width);
  const kept = children.filter((c) => c.z.whz !== null && !beyond(c.z.whz, 'whz', limits));
  const values = kept.map((c) => c.z.whz as number);
  const known = children.filter((c) => c.z.whz !== null).length;
  // Ages typed in whole years cannot be split at 30 months.
  const ages = children
    .filter((c) => c.ageDays !== null)
    .map((c) => c.months)
    .filter((m): m is number => m !== null && m >= 6 && m < 60);
  const younger = ages.filter((m) => m < 30).length;

  const results: CheckResult[] = [
    flagged(children, known - kept.length),
    ratio(
      'sexRatio',
      children.filter((c) => c.sex === 'boy').length,
      children.filter((c) => c.sex === 'girl').length,
      0.5,
    ),
    ratio('ageRatio', younger, ages.length - younger, ageRatio / (1 + ageRatio)),
    digits('digitsWeight', children),
    digits('digitsHeight', children),
    digits('digitsMuac', children),
    shape('spread', values),
    shape('skew', values),
    shape('kurtosis', values),
    clumping(kept),
  ];
  const ran = results.filter((r) => r.points !== null).length;
  const enough = children.length >= FEWEST_FOR_TOTAL && ran > 0;
  const total = enough ? results.reduce((sum, r) => sum + (r.points ?? 0), 0) : null;
  return {
    results,
    total,
    band: total === null ? null : bandFor(total),
    ran,
    children: children.length,
  };
}

export type CompletenessField = 'sex' | 'age' | 'kg' | 'cm' | 'muac';
export interface Missing {
  field: CompletenessField;
  missing: number;
  of: number;
  percent: number;
}

/** What the WHO/UNICEF working group asks to see. No total, no class and no points, on purpose. */
export interface PlainView {
  missing: Missing[];
  boys: number;
  girls: number;
  ages: { band: string; n: number }[];
  digits: { kg: DigitTest | null; cm: DigitTest | null; muac: DigitTest | null };
  /** Percent of known scores beyond the fixed limits; `any` counts a child once. */
  impossible: Record<'haz' | 'waz' | 'whz' | 'any', number | null>;
  /** Mean, spread and shape within the fixed limits. */
  spread: Partial<Record<IndexKey, Moments>>;
}

const YEARS: readonly [string, number, number][] = [
  ['6-11', 6, 12],
  ['12-23', 12, 24],
  ['24-35', 24, 36],
  ['36-47', 36, 48],
  ['48-59', 48, 60],
];

export function completeness(children: readonly Scored[]): Missing[] {
  const missing: Record<CompletenessField, number> = { sex: 0, age: 0, kg: 0, cm: 0, muac: 0 };
  for (const c of children) {
    if (c.sex === null) missing.sex++;
    if (c.months === null) missing.age++;
    if (c.kg === null) missing.kg++;
    if (c.cm === null) missing.cm++;
    if (c.muacMm === null) missing.muac++;
  }
  return missingPercent(missing, children.length);
}

export const missingPercent = (missing: Record<CompletenessField, number>, of: number): Missing[] =>
  (Object.keys(missing) as CompletenessField[]).map((field) => ({
    field,
    missing: missing[field],
    of,
    percent: of === 0 ? 0 : (100 * missing[field]) / of,
  }));

/**
 * The same data without points. `missing` can come from the whole file (see `Opened.missing`), because children without a
 * sex or an age have already left the analysis.
 */
export function plainView(
  children: readonly Scored[],
  missing: Missing[] = completeness(children),
): PlainView {
  const limits = fixedLimits();
  const percentBeyond = (test: (c: Scored) => boolean, known: (c: Scored) => boolean) => {
    const all = children.filter(known);
    return all.length === 0 ? null : (100 * all.filter(test).length) / all.length;
  };
  const impossible = { any: null } as PlainView['impossible'];
  const spread: PlainView['spread'] = {};
  for (const index of LIMITED) {
    impossible[index] = percentBeyond(
      (c) => beyond(c.z[index], index, limits),
      (c) => c.z[index] !== null,
    );
    const m = moments(within(children, index, limits));
    if (m) spread[index] = m;
  }
  impossible.any = percentBeyond(
    (c) => LIMITED.some((i) => beyond(c.z[i], i, limits)),
    (c) => LIMITED.some((i) => c.z[i] !== null),
  );
  return {
    missing,
    boys: children.filter((c) => c.sex === 'boy').length,
    girls: children.filter((c) => c.sex === 'girl').length,
    ages: YEARS.map(([band, from, below]) => ({
      band,
      n: children.filter((c) => c.months !== null && c.months >= from && c.months < below).length,
    })),
    digits: {
      kg: lastDigits(
        children.map((c) => c.kg),
        'tenth',
      ),
      cm: lastDigits(
        children.map((c) => c.cm),
        'tenth',
      ),
      muac: lastDigits(
        children.map((c) => c.muacMm),
        'whole',
      ),
    },
    impossible,
    spread,
  };
}
