// SPDX-License-Identifier: GPL-3.0-or-later
/** How many children are wasted, stunted or underweight, by severity and by both kinds of limits. */
import { beyond, fixedLimits, type Limits, surveyLimits } from './limits.ts';
import { type Estimate, estimate } from './survey.ts';
import type { LimitRule, Scored } from './types.ts';

export type RateKey = 'wasting' | 'wastingArm' | 'stunting' | 'underweight';
export type Severity = 'all' | 'moderate' | 'severe';

export interface Rate {
  key: RateKey;
  severity: Severity;
  /** `none` for arm circumference, which has no limits. */
  rule: LimitRule | 'none';
  estimate: Estimate | null;
}

/** Arm circumference limits in mm: WHO and UNICEF, joint statement, 2009. Protocols differ between countries. */
export const ARM_WASTED = 125;
export const ARM_SEVERE = 115;

const inSeverity = (severity: Severity, wasted: boolean, severe: boolean): boolean =>
  severity === 'all' ? wasted : severity === 'severe' ? severe : wasted && !severe;

const index = { wasting: 'whz', stunting: 'haz', underweight: 'waz' } as const;

/**
 * 1 for a case, 0 for no case, `null` when unknown or beyond the limits.
 * A child with swelling of both feet counts as severely wasted and underweight, whatever the measurements.
 */
export function caseOf(child: Scored, key: RateKey, severity: Severity, limits: Limits): 0 | 1 | null {
  if (key === 'wastingArm' && child.months !== null && (child.months < 6 || child.months >= 60)) return null;
  let wasted: boolean;
  let severe: boolean;
  if (key !== 'stunting' && child.oedema) {
    wasted = true;
    severe = true;
  } else if (key === 'wastingArm') {
    if (child.muacMm === null) return null;
    wasted = child.muacMm < ARM_WASTED;
    severe = child.muacMm < ARM_SEVERE;
  } else {
    const z = child.z[index[key]];
    if (z === null || beyond(z, index[key], limits)) return null;
    wasted = z < -2;
    severe = z < -3;
  }
  return inSeverity(severity, wasted, severe) ? 1 : 0;
}

export function rate(
  children: readonly Scored[],
  key: RateKey,
  severity: Severity,
  limits: Limits,
): Estimate | null {
  // Oedema alone cannot establish an arm-based prevalence when nobody had an arm measurement.
  if (
    key === 'wastingArm' &&
    !children.some((c) => c.muacMm !== null && (c.months === null || (c.months >= 6 && c.months < 60)))
  )
    return null;
  if ((key === 'wasting' || key === 'underweight') && !children.some((c) => c.z[index[key]] !== null))
    return null;
  return estimate(
    children.map((c) => ({
      x: caseOf(c, key, severity, limits),
      weight: c.weighting,
      cluster: c.cluster,
      stratum: c.stratum,
      inDomain: true,
    })),
  );
}

/** Every rate, for both limit rules unless you ask for one. */
export function rates(
  children: readonly Scored[],
  options: { rules?: LimitRule[]; width?: number } = {},
): Rate[] {
  const { rules = ['survey', 'fixed'], width = 3 } = options;
  const severities: Severity[] = ['all', 'moderate', 'severe'];
  const out: Rate[] = [];
  for (const severity of severities)
    out.push({
      key: 'wastingArm',
      severity,
      rule: 'none',
      estimate: rate(children, 'wastingArm', severity, fixedLimits()),
    });
  for (const rule of rules) {
    const limits = rule === 'survey' ? surveyLimits(children, width) : fixedLimits();
    for (const key of ['wasting', 'stunting', 'underweight'] as const)
      for (const severity of severities)
        out.push({ key, severity, rule, estimate: rate(children, key, severity, limits) });
  }
  return out;
}

/** Finds one rate in the list `rates` returns. */
export const findRate = (
  all: readonly Rate[],
  key: RateKey,
  severity: Severity,
  rule: Rate['rule'],
): Estimate | null =>
  all.find((r) => r.key === key && r.severity === severity && r.rule === rule)?.estimate ?? null;

export type SeverityClass = 'very low' | 'low' | 'medium' | 'high' | 'very high';
const CLASSES: readonly SeverityClass[] = ['very low', 'low', 'medium', 'high', 'very high'];
const EDGES = { wasting: [2.5, 5, 10, 15], stunting: [2.5, 10, 20, 30] } as const;

/** How serious a rate is for a population. Source: de Onis and others 2019, Table 1, doi 10.1017/S1368980018002434. */
export function severityClass(key: 'wasting' | 'stunting', percent: number): SeverityClass {
  const passed = EDGES[key].filter((edge) => percent >= edge).length;
  return CLASSES[passed] as SeverityClass;
}
