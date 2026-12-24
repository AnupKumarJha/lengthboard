// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The measuring-error experiment. If each height had been read with this much extra random error, what would the rate of the
 * very same children look like? Every position of the slider uses the same draws, so the marks move and do not jump.
 */
import { fixedLimits, surveyLimits } from './limits.ts';
import { mulberry32, normalFrom } from './random.ts';
import { caseOf } from './rates.ts';
import type { LimitRule, Scored, Sex, TableRule } from './types.ts';
import { lmsAtHeight, round2, sdValue, weightForHeightRow } from './zscore.ts';

export interface Experiment {
  /** Standard deviation of the added error, in cm. */
  errorCm: number;
  /** How many times the whole survey was read again; the rates are averages over these. */
  draws: number;
  /** Share of children, 0 to 1, under each kind of limits. `null` when nobody has a score. */
  wasting: Record<LimitRule, number | null>;
  severe: Record<LimitRule, number | null>;
  /** The heights of the first draw, in cm, for the marks on the ruler. Child `rows[i]` has `heights[i]`. */
  heights: Float64Array;
  rows: readonly number[];
}

/** The step between two heights in the growth tables, 0.1 cm, is also how finely heights are written down. */
const TENTHS = 10;
const LOWEST = 450;
const HIGHEST = 1200;

/** Everything about one row of a weight-for-height table that does not depend on the child. */
interface PreparedTable {
  l: Float64Array;
  inverseM: Float64Array;
  inverseSL: Float64Array;
  low3: Float64Array;
  lowStep: Float64Array;
  high3: Float64Array;
  highStep: Float64Array;
}

function prepareTable(sex: Sex, table: 'length' | 'height'): PreparedTable {
  const make = () => new Float64Array(HIGHEST - LOWEST + 1).fill(Number.NaN);
  const out: PreparedTable = {
    l: make(),
    inverseM: make(),
    inverseSL: make(),
    low3: make(),
    lowStep: make(),
    high3: make(),
    highStep: make(),
  };
  for (let t = LOWEST; t <= HIGHEST; t++) {
    const lms = lmsAtHeight(sex, t / TENTHS, table);
    if (!lms) continue;
    const i = t - LOWEST;
    out.l[i] = lms.l;
    out.inverseM[i] = 1 / lms.m;
    out.inverseSL[i] = 1 / (lms.s * lms.l);
    out.low3[i] = sdValue(lms, -3);
    out.lowStep[i] = sdValue(lms, -2) - (out.low3[i] as number);
    out.high3[i] = sdValue(lms, 3);
    out.highStep[i] = (out.high3[i] as number) - sdValue(lms, 2);
  }
  return out;
}

function fastScore(kg: number, tenths: number, t: PreparedTable): number {
  const i = tenths - LOWEST;
  if (i < 0 || i > HIGHEST - LOWEST) return Number.NaN;
  const z = ((kg * (t.inverseM[i] as number)) ** (t.l[i] as number) - 1) * (t.inverseSL[i] as number);
  if (z > 3) return round2(3 + (kg - (t.high3[i] as number)) / (t.highStep[i] as number));
  if (z < -3) return round2(-3 + (kg - (t.low3[i] as number)) / (t.lowStep[i] as number));
  return round2(z);
}

interface Prepared {
  kg: number;
  tenths: number;
  weighting: number;
  /** For a table that depends on age or position: the one table, and the correction in tenths. */
  fixed: { table: PreparedTable; shift: number } | null;
  child: Scored;
}

/**
 * Prepares the experiment once; call the result for each position of the slider. Positions are remembered.
 * At zero error the rates are exactly those of the recorded survey.
 */
export function prepareExperiment(
  children: readonly Scored[],
  seed: number,
  options: { table?: TableRule; draws?: number } = {},
): (errorCm: number) => Experiment {
  const { table: rule = 'age' } = options;
  const n = children.length;
  const draws = options.draws ?? Math.min(64, Math.max(8, Math.floor(60_000 / Math.max(1, n))));
  const tables: Record<Sex, Record<'length' | 'height', PreparedTable>> = {
    boy: { length: prepareTable('boy', 'length'), height: prepareTable('boy', 'height') },
    girl: { length: prepareTable('girl', 'length'), height: prepareTable('girl', 'height') },
  };
  const withHeight = children.filter((c) => c.cm !== null);
  const rows = withHeight.map((c) => c.row);
  const oedemaWeight = children.reduce((sum, c) => sum + (c.oedema ? c.weighting : 0), 0);

  const scored: { index: number; p: Prepared }[] = [];
  withHeight.forEach((child, index) => {
    const { sex, kg, cm, months } = child;
    // Swollen children count as cases whatever their height, so they need no score.
    if (sex === null || kg === null || cm === null || child.oedema) return;
    if (months !== null && (months < 0 || months >= 60)) return;
    let fixed: Prepared['fixed'] = null;
    if (typeof rule !== 'number' && (child.ageDays !== null || child.position !== null)) {
      const row = weightForHeightRow(child, cm, rule);
      fixed = { table: tables[sex][row.table], shift: Math.round((row.cm - cm) * TENTHS) };
    }
    scored.push({
      index,
      p: { kg, tenths: Math.round(cm * TENTHS), weighting: child.weighting, fixed, child },
    });
  });

  const normal = normalFrom(mulberry32(seed));
  const luck = Float64Array.from({ length: draws * withHeight.length }, normal);
  const z = new Float64Array(scored.length);
  const limitsFixed = fixedLimits();

  const scoreFor = (p: Prepared, tenths: number): number => {
    if (p.fixed) return fastScore(p.kg, tenths + p.fixed.shift, p.fixed.table);
    const row = weightForHeightRow(p.child, tenths / TENTHS, rule);
    return fastScore(p.kg, Math.round(row.cm * TENTHS), tables[p.child.sex as Sex][row.table]);
  };

  const share = (low: number, high: number, cut: number): number | null => {
    let cases = oedemaWeight;
    let all = oedemaWeight;
    for (let i = 0; i < z.length; i++) {
      const v = z[i] as number;
      // A missing score is NaN and fails both comparisons.
      if (!(v >= low && v <= high)) continue;
      const w = (scored[i] as { p: Prepared }).p.weighting;
      all += w;
      if (v < cut) cases += w;
    }
    return all > 0 ? cases / all : null;
  };

  const recorded = (): Experiment => {
    const rate = (limits: ReturnType<typeof fixedLimits>, severity: 'all' | 'severe') => {
      let cases = 0;
      let all = 0;
      for (const c of children) {
        const x = caseOf(c, 'wasting', severity, limits);
        if (x === null) continue;
        all += c.weighting;
        cases += c.weighting * x;
      }
      return all > 0 ? cases / all : null;
    };
    const own = surveyLimits(children);
    return {
      errorCm: 0,
      draws: 1,
      wasting: { survey: rate(own, 'all'), fixed: rate(limitsFixed, 'all') },
      severe: { survey: rate(own, 'severe'), fixed: rate(limitsFixed, 'severe') },
      heights: Float64Array.from(withHeight, (c) => c.cm as number),
      rows,
    };
  };

  const run = (errorCm: number): Experiment => {
    if (errorCm === 0) return recorded();
    const sums = { wasting: { survey: 0, fixed: 0 }, severe: { survey: 0, fixed: 0 } };
    let empty = false;
    const add = (at: 'wasting' | 'severe', limitRule: LimitRule, value: number | null) => {
      if (value === null) empty = true;
      else sums[at][limitRule] += value / draws;
    };
    const moved = (child: Scored, draw: number, index: number) =>
      Math.round(
        ((child.cm as number) + errorCm * (luck[draw * withHeight.length + index] as number)) * TENTHS,
      );
    for (let k = 0; k < draws; k++) {
      let sum = 0;
      let known = 0;
      scored.forEach(({ index, p }, i) => {
        const v = scoreFor(p, moved(p.child, k, index));
        z[i] = v;
        if (!Number.isNaN(v)) {
          sum += v;
          known++;
        }
      });
      const mean = sum / known;
      add('wasting', 'survey', share(mean - 3, mean + 3, -2));
      add('severe', 'survey', share(mean - 3, mean + 3, -3));
      add('wasting', 'fixed', share(limitsFixed.low.whz as number, limitsFixed.high.whz as number, -2));
      add('severe', 'fixed', share(limitsFixed.low.whz as number, limitsFixed.high.whz as number, -3));
    }
    const orNull = (r: Record<LimitRule, number>) => (empty ? { survey: null, fixed: null } : r);
    return {
      errorCm,
      draws,
      wasting: orNull(sums.wasting),
      severe: orNull(sums.severe),
      heights: Float64Array.from(withHeight, (c, i) => moved(c, 0, i) / TENTHS),
      rows,
    };
  };

  const remembered = new Map<number, Experiment>();
  return (errorCm) => {
    if (!(errorCm >= 0 && errorCm <= 10)) throw new RangeError('The added error must be between 0 and 10 cm');
    const known = remembered.get(errorCm);
    if (known) return known;
    const result = run(errorCm);
    remembered.set(errorCm, result);
    return result;
  };
}
