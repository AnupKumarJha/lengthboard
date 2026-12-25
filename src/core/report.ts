// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Ties reading, scoring, plausibility checks, rates, tonight's view and CSV export together.
 * `analyse()` refuses to run on a blocked file: this is the single door to results.
 */
import { type PlainView, plainView, type TenChecks, tenChecks } from './checks.ts';
import { beyond, fixedLimits, LIMITED, type Limits, surveyLimits } from './limits.ts';
import { ARM_SEVERE, findRate, type Rate, rates } from './rates.ts';
import { setAside } from './read/cells.ts';
import type { GuardHit, Opened } from './read/mapping.ts';
import { evenings, tonight, type UnitReport } from './tonight.ts';
import type { LimitRule, Scored, TableRule } from './types.ts';
import { scoreChildren } from './zscore.ts';

export const VERSION = '0.1.0';

/** Thrown when someone asks for results from a file whose columns or units are still in doubt. */
export class BlockedError extends Error {
  readonly guardIds: string[];
  /** What has to be settled first, with rows and the proposed repair. */
  readonly guards: GuardHit[];
  constructor(guards: GuardHit[]) {
    const guardIds = guards.map((g) => g.id);
    super(`Blocked by guards: ${guardIds.join(', ')}`);
    this.name = 'BlockedError';
    this.guardIds = guardIds;
    this.guards = guards;
  }
}

export interface SensitivityRow {
  table: TableRule;
  rule: LimitRule;
  wasting: number | null;
  n: number;
}

export interface Survey {
  opened: Opened;
  scored: Scored[];
  limits: Record<LimitRule, Limits>;
  checks: TenChecks;
  plain: PlainView;
  rates: Rate[];
  teams: UnitReport[];
  clusters: UnitReport[];
  dates: string[];
  /** Children with MUAC < 115 mm or oedema, for referral verification under local protocols. */
  urgentRows: number[];
  /** Rows with an arm reading that could not be used. The list of urgent rows cannot know about these children. */
  armNotRead: number[];
  sensitivity: SensitivityRow[];
  table: TableRule;
  width: number;
}

export function analyse(
  opened: Opened,
  options: { table?: TableRule; width?: number; until?: string } = {},
): Survey {
  if (opened.blocked) {
    throw new BlockedError(opened.guards.filter((g) => g.level === 'stop'));
  }
  const { table = 'age', width = 3, until } = options;
  const scored = scoreChildren(opened.children, { table });
  const limits: Record<LimitRule, Limits> = {
    survey: surveyLimits(scored, width),
    fixed: fixedLimits(),
  };
  const checks = tenChecks(scored, { width });
  const plain = plainView(scored, opened.missing);
  const allRates = rates(scored, { width });
  const teams = tonight(scored, 'team', { until });
  const clusters = tonight(scored, 'cluster', { until });
  const dates = evenings(scored);
  const urgentRows = scored
    .filter(
      (c) => c.oedema || (c.muacMm !== null && c.muacMm < ARM_SEVERE && (c.months === null || c.months >= 6)),
    )
    .map((c) => c.row);
  const armNotRead = [...new Set(opened.cells.filter((c) => c.field === 'muac').map((c) => c.row))];

  const hasPosition = opened.children.some((c) => c.position !== null);
  const tablesToCheck: TableRule[] = hasPosition ? ['age', 'recorded', 87, 85] : ['age', 87, 85];
  const sensitivity: SensitivityRow[] = [];
  for (const t of tablesToCheck) {
    const s = t === table ? scored : scoreChildren(opened.children, { table: t });
    const r = t === table ? allRates : rates(s, { width });
    for (const rule of ['survey', 'fixed'] as const) {
      const est = findRate(r, 'wasting', 'all', rule);
      sensitivity.push({
        table: t,
        rule,
        n: est?.n ?? 0,
        wasting: est && est.n >= 30 ? est.rate : null,
      });
    }
  }

  return {
    opened,
    scored,
    limits,
    checks,
    plain,
    rates: allRates,
    teams,
    clusters,
    dates,
    urgentRows,
    armNotRead,
    sensitivity,
    table,
    width,
  };
}

/** Protects spreadsheet programs from interpreting exported text cells as formulas. */
export function safeCsvCell(value: string, sep: string): string {
  const safe = /^\s*[=+\-@]/.test(value) ? `'${value}` : value;
  if (safe.includes(sep) || safe.includes('"') || safe.includes('\n') || safe.includes('\r')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/** Formats scored children (plus excluded rows) as UTF-8 CSV with BOM. French uses `;` and decimal commas. */
export function childrenToCsv(survey: Survey, lang: 'en' | 'fr' = 'en'): string {
  const sep = lang === 'fr' ? ';' : ',';
  const num = (v: number | null, digits?: number): string => {
    if (v === null) return '';
    const s = digits !== undefined ? v.toFixed(digits) : String(v);
    return lang === 'fr' ? s.replace('.', ',') : s;
  };
  const header = [
    'row',
    'cluster',
    'team',
    'sex',
    'months',
    'kg',
    'cm',
    'muac_mm',
    'oedema',
    'cm_used',
    'haz',
    'waz',
    'whz',
    'bmiz',
    'muacz',
    'beyond_fixed',
    'beyond_survey',
    'left_out',
  ];
  const rows: { row: number; line: string }[] = [];
  for (const c of survey.scored) {
    const bf = LIMITED.filter((i) => beyond(c.z[i], i, survey.limits.fixed)).join('+');
    const bs = LIMITED.filter((i) => beyond(c.z[i], i, survey.limits.survey)).join('+');
    const fields = [
      String(c.row),
      c.cluster ?? '',
      c.team ?? '',
      c.sex ?? '',
      num(c.months, 2),
      num(c.kg),
      num(c.cm),
      num(c.muacMm),
      c.oedema ? '1' : '0',
      num(c.cmUsed),
      num(c.z.haz, 2),
      num(c.z.waz, 2),
      num(c.z.whz, 2),
      num(c.z.bmiz, 2),
      num(c.z.muacz, 2),
      bf,
      bs,
      '',
    ];
    rows.push({
      row: c.row,
      line: fields.map((f, i) => (i === 1 || i === 2 ? safeCsvCell(f, sep) : f)).join(sep),
    });
  }
  for (const ex of survey.opened.excluded) {
    const fields = [String(ex.row), ...new Array<string>(16).fill(''), ex.reason];
    rows.push({
      row: ex.row,
      line: fields.map((f, i) => (i === 1 || i === 2 ? safeCsvCell(f, sep) : f)).join(sep),
    });
  }
  rows.sort((a, b) => a.row - b.row);
  return `\ufeff${header.join(sep)}\n${rows.map((r) => r.line).join('\n')}\n`;
}

/**
 * Rows to compare with the paper forms: scores beyond either set of limits, rows that were left out, and cells that count
 * as missing because of what was typed. The last column says why, in words.
 */
export function flaggedRowsToCsv(survey: Survey, lang: 'en' | 'fr' = 'en'): string {
  const sep = lang === 'fr' ? ';' : ',';
  const num = (v: number | null, digits?: number): string => {
    if (v === null) return '';
    const s = digits !== undefined ? v.toFixed(digits) : String(v);
    return lang === 'fr' ? s.replace('.', ',') : s;
  };
  const header = [
    'row',
    'cluster',
    'team',
    'sex',
    'months',
    'kg',
    'cm',
    'haz',
    'waz',
    'whz',
    'beyond_fixed',
    'beyond_survey',
    'why',
  ];
  const lines: { row: number; line: string }[] = [];
  const whyOf = new Map<number, string[]>();
  for (const { row, text } of setAside(survey.opened, lang))
    whyOf.set(row, [...(whyOf.get(row) ?? []), text]);
  const inAnalysis = new Set(survey.scored.map((c) => c.row));
  for (const c of survey.scored) {
    const bf = LIMITED.filter((i) => beyond(c.z[i], i, survey.limits.fixed));
    const bs = LIMITED.filter((i) => beyond(c.z[i], i, survey.limits.survey));
    const why = whyOf.get(c.row) ?? [];
    if (bf.length === 0 && bs.length === 0 && why.length === 0) continue;
    if (bf.length > 0 || bs.length > 0)
      why.unshift(lang === 'fr' ? 'score hors limites' : 'score beyond the limits');
    const fields = [
      String(c.row),
      c.cluster ?? '',
      c.team ?? '',
      c.sex ?? '',
      num(c.months, 2),
      num(c.kg),
      num(c.cm),
      num(c.z.haz, 2),
      num(c.z.waz, 2),
      num(c.z.whz, 2),
      bf.join('+'),
      bs.join('+'),
      why.join('; '),
    ];
    lines.push({
      row: c.row,
      line: fields.map((f, i) => (i === 1 || i === 2 || i === 12 ? safeCsvCell(f, sep) : f)).join(sep),
    });
  }
  for (const [row, why] of whyOf) {
    if (inAnalysis.has(row)) continue;
    lines.push({
      row,
      line: [String(row), ...new Array<string>(11).fill(''), safeCsvCell(why.join('; '), sep)].join(sep),
    });
  }
  lines.sort((a, b) => a.row - b.row);
  return `\ufeff${[header.join(sep), ...lines.map((l) => l.line)].join('\n')}\n`;
}
