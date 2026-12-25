// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Which team, or which cluster, to look at first. Six tests per unit, read together with Holm's adjustment, so that a
 * quiet evening stays quiet. The rule is ours; docs/VALIDATION.md gives its false alarms and what it misses.
 */
import { type DigitUnit, evenOnly, lastDigits } from './digits.ts';
import { beyond, surveyLimits } from './limits.ts';
import { binomialUpper, chi2Lower, chi2Upper, holm, moments } from './stats.ts';
import type { Scored } from './types.ts';
import { clusterName } from './types.ts';

export type TonightTest = 'flags' | 'wide' | 'alike' | 'digitsWeight' | 'digitsHeight' | 'digitsMuac';

export interface UnitFinding {
  test: TonightTest;
  /** `flags`: children beyond the limits. `wide`, `alike`: SD of weight-for-height. Digits: the digit score. */
  value: number;
  /** Children the test rests on. */
  n: number;
  p: number;
  /** The same, allowing for every test made this evening. */
  adjusted: number;
  /** `first`: look here first. `maybe`: could be chance. */
  level: 'first' | 'maybe' | 'quiet';
}

export interface UnitReport {
  unit: string;
  n: number;
  clusters: string[];
  /** Too few children for any judgement; `findings` is then empty. */
  tooFew: boolean;
  findings: UnitFinding[];
  /**
   * How many readings end in 0 or 5: heights, or arm readings when no height was taken. Counted for every unit, also for
   * those with too few children to judge, because "14 of 14" is worth a visit on the first evening.
   */
  rounded: { of: 'height' | 'arm'; count: number; n: number } | null;
  /** For information only: teams visit different places, so different averages are normal. */
  meanWhz: number | null;
}

/** Fewer children than this in a unit are not judged. */
export const FEWEST_IN_UNIT = 20;

const DIGIT_TESTS: readonly { test: TonightTest; unit: DigitUnit; of: (c: Scored) => number | null }[] = [
  { test: 'digitsWeight', unit: 'tenth', of: (c) => c.kg },
  { test: 'digitsHeight', unit: 'tenth', of: (c) => c.cm },
  { test: 'digitsMuac', unit: 'whole', of: (c) => c.muacMm },
];

interface Raw extends Omit<UnitFinding, 'adjusted' | 'level'> {
  /** The size of the effect is worth a visit, whatever its p value. */
  large: boolean;
}

/** Natural order, so that team 10 comes after team 9. */
export const byName = (a: string, b: string): number => a.localeCompare(b, 'en', { numeric: true });

/** The days of measurement in the file, in order. */
export function evenings(children: readonly Scored[]): string[] {
  return [...new Set(children.map((c) => c.measured).filter((d): d is string => d !== null))].sort();
}

/**
 * Looks at every team or cluster. `until` (YYYY-MM-DD) keeps only the children measured up to that evening; children
 * without a date are then left out.
 */
export function tonight(
  children: readonly Scored[],
  by: 'team' | 'cluster',
  options: { until?: string; minimum?: number } = {},
): UnitReport[] {
  const { until, minimum = FEWEST_IN_UNIT } = options;
  const soFar = until ? children.filter((c) => c.measured !== null && c.measured <= until) : children;
  const limits = surveyLimits(soFar);
  const allArms = lastDigits(
    soFar.map((c) => c.muacMm),
    'whole',
  );
  const tapeIsEven = allArms !== null && evenOnly(allArms);

  const units = new Map<string, Scored[]>();
  for (const c of soFar) {
    const name = by === 'cluster' ? clusterName(c) : c.team;
    if (name === null) continue;
    const list = units.get(name);
    if (list) list.push(c);
    else units.set(name, [c]);
  }

  const reports: UnitReport[] = [];
  const raw: { report: UnitReport; test: Raw }[] = [];
  for (const [unit, own] of [...units].sort(([a], [b]) => byName(a, b))) {
    const known = own.map((c) => c.z.whz).filter((z): z is number => z !== null);
    const kept = known.filter((z) => !beyond(z, 'whz', limits));
    const report: UnitReport = {
      unit,
      n: own.length,
      clusters: [...new Set(own.map(clusterName).filter((c): c is string => c !== null))].sort(byName),
      tooFew: own.length < minimum,
      findings: [],
      rounded: roundedOf(own),
      meanWhz: kept.length > 0 ? kept.reduce((a, b) => a + b, 0) / kept.length : null,
    };
    reports.push(report);
    if (report.tooFew) continue;
    for (const test of testsOf(own, known, kept, minimum, tapeIsEven)) raw.push({ report, test });
  }

  const adjusted = holm(raw.map((r) => r.test.p));
  raw.forEach(({ report, test: { large, ...rest } }, i) => {
    const a = adjusted[i] as number;
    const level = !large ? 'quiet' : a < 0.05 ? 'first' : rest.p < 0.05 ? 'maybe' : 'quiet';
    report.findings.push({ ...rest, adjusted: a, level });
  });
  return reports;
}

function roundedOf(own: readonly Scored[]): UnitReport['rounded'] {
  const heights = lastDigits(
    own.map((c) => c.cm),
    'tenth',
  );
  if (heights) return { of: 'height', count: heights.endIn0or5, n: heights.n };
  const arms = lastDigits(
    own.map((c) => c.muacMm),
    'whole',
  );
  return arms ? { of: 'arm', count: arms.endIn0or5, n: arms.n } : null;
}

function testsOf(
  own: readonly Scored[],
  known: readonly number[],
  kept: readonly number[],
  minimum: number,
  tapeIsEven: boolean,
): Raw[] {
  const out: Raw[] = [];
  if (known.length >= minimum) {
    const flags = known.length - kept.length;
    out.push({
      test: 'flags',
      value: flags,
      n: known.length,
      p: binomialUpper(flags, known.length, 0.025),
      large: flags / known.length > 0.025,
    });
    const m =
      kept.length >= minimum && kept.every((x) => x === kept[0]) ? { n: kept.length, sd: 0 } : moments(kept);
    if (m && m.n >= minimum) {
      const df = m.n - 1;
      const squares = df * m.sd ** 2;
      // Children in one place normally spread between 0.9 and 1.1 around their average, so those are the values to beat.
      out.push({
        test: 'wide',
        value: m.sd,
        n: m.n,
        p: chi2Upper(squares / 1.1 ** 2, df),
        large: m.sd > 1.1,
      });
      out.push({
        test: 'alike',
        value: m.sd,
        n: m.n,
        p: chi2Lower(squares / 0.9 ** 2, df),
        large: m.sd < 0.9,
      });
    }
  }
  for (const { test, unit, of } of DIGIT_TESTS) {
    if (test === 'digitsMuac' && tapeIsEven) continue;
    const t = lastDigits(own.map(of), unit);
    if (!t || t.n < minimum) continue;
    out.push({ test, value: t.score, n: t.n, p: t.p, large: t.score > 12 });
  }
  return out;
}
