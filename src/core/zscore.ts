// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Z-scores from the WHO Child Growth Standards (2006).
 * Method: WHO Child Growth Standards, Methods and development, 2006, chapter 7 (restricted LMS).
 * The corrections for position and the choice of table follow WHO's R package `anthro`, commit b776d8a1.
 */
import { type Curve, curve } from './tables.ts';
import type { Child, IndexKey, Position, Scored, Sex, TableRule, ZScores } from './types.ts';

export const DAYS_PER_MONTH = 30.4375;
/** Two years. From this day on children are compared as measured standing. */
export const TWO_YEARS = 731;
/** A child is about this much longer lying than standing, in centimetres. */
export const LYING_MINUS_STANDING = 0.7;

export interface Lms {
  l: number;
  m: number;
  s: number;
}

const at = (c: Curve, i: number): Lms | null => {
  const l = c.l[i];
  return l === undefined ? null : { l, m: c.m[i] as number, s: c.s[i] as number };
};

const ageTable = { haz: 'length', waz: 'weight', bmiz: 'bmi', muacz: 'arm' } as const;

/** L, M and S for an age in whole days: 0 to 1826, or 91 to 1826 for arm circumference. Outside, `null`. */
export function lmsAt(index: keyof typeof ageTable, sex: Sex, ageDays: number): Lms | null {
  const c = curve(ageTable[index], sex);
  return at(c, ageDays - c.first);
}

/** L, M and S of weight for a length (45 to 110 cm) or a height (65 to 120 cm), linear between rows. Outside, `null`. */
export function lmsAtHeight(sex: Sex, cm: number, table: 'length' | 'height'): Lms | null {
  const c = curve(table === 'length' ? 'weightForLength' : 'weightForHeight', sex);
  // The row is found in whole tenths. 102.4 is not exact in binary, and a plain floor could pick row 102.3.
  const tenths = cm * 10;
  const row = Math.floor(tenths + 1e-6);
  const between = tenths - row;
  const low = at(c, row - c.first);
  if (!low || between < 1e-6) return low;
  const high = at(c, row + 1 - c.first);
  if (!high) return null;
  const mix = (a: number, b: number) => a + between * (b - a);
  return { l: mix(low.l, high.l), m: mix(low.m, high.m), s: mix(low.s, high.s) };
}

/** The measurement a child would have at `k` standard deviations. */
export function sdValue({ l, m, s }: Lms, k: number): number {
  return m * (1 + l * s * k) ** (1 / l);
}

/**
 * The z-score of a measurement. `restricted` is for everything that includes weight, and for arm circumference:
 * beyond 3 SD the distance is counted in steps the size of the last whole one.
 */
export function zFromLms(y: number, lms: Lms, restricted: boolean): number {
  // The published tables have no L of zero. If one appears, the logarithm form is needed and this code is wrong.
  if (lms.l === 0) throw new RangeError('L is zero in the growth table');
  const z = ((y / lms.m) ** lms.l - 1) / (lms.s * lms.l);
  if (!restricted || (z >= -3 && z <= 3)) return z;
  const side = z > 0 ? 1 : -1;
  const third = sdValue(lms, 3 * side);
  const second = sdValue(lms, 2 * side);
  return side * (3 + (y - third) / (third - second));
}

/** Whole days, rounded to the nearest. */
export function ageInDays(months: number): number {
  return Math.floor(months * DAYS_PER_MONTH + 0.5);
}

/** Removes the tail binary arithmetic leaves on a sum of short decimals: 103.1 - 0.7 becomes 102.4. */
const tidy = (x: number) => Math.round(x * 1e6) / 1e6;

/** Under 9 months a baby cannot be measured standing, so that entry is taken for a slip and ignored. */
const believable = (position: Position | null, months: number | null): Position | null =>
  position === 'standing' && months !== null && months < 9 ? null : position;

/**
 * Length for a child under two years, height from then on. A child measured in the other position is corrected by 0.7 cm.
 * `months` only matters for ages typed as decimal months just under 9.
 */
export function adjustedHeight(
  cm: number,
  ageDays: number | null,
  position: Position | null,
  months: number | null = ageDays === null ? null : ageDays / DAYS_PER_MONTH,
): number {
  const p = believable(position, months);
  if (ageDays === null || p === null) return cm;
  if (ageDays < TWO_YEARS && p === 'standing') return tidy(cm + LYING_MINUS_STANDING);
  if (ageDays >= TWO_YEARS && p === 'lying') return tidy(cm - LYING_MINUS_STANDING);
  return cm;
}

/** To two decimals, nearest; an exact tie goes to the even digit, as in R. */
export function round2(x: number): number {
  const low = Math.floor(x * 100) / 100;
  const high = Math.ceil(x * 100) / 100;
  const down = x - low;
  const up = high - x;
  const even = Math.floor(x * 100) % 2 === 0;
  // Adding 0 turns -0 into 0.
  return (down < up || (down === up && even) ? low : high) + 0;
}

/**
 * Which weight-for-height table a child goes to, and the centimetres to look up in it. A length is turned into a height,
 * or the other way round, only when the file says the child was measured in the other position than the table expects.
 */
export function weightForHeightRow(
  child: Pick<Child, 'ageDays' | 'months' | 'position'>,
  cm: number,
  rule: TableRule,
): { table: 'length' | 'height'; cm: number } {
  const position = believable(child.position, child.months);
  let lying: boolean;
  if (typeof rule === 'number') lying = cm < rule;
  else if (rule === 'recorded' && position) lying = position === 'lying';
  else if (child.ageDays !== null) lying = child.ageDays < TWO_YEARS;
  else if (position) lying = position === 'lying';
  else lying = cm < 87;
  if (position === 'standing' && lying) return { table: 'length', cm: tidy(cm + LYING_MINUS_STANDING) };
  if (position === 'lying' && !lying) return { table: 'height', cm: tidy(cm - LYING_MINUS_STANDING) };
  return { table: lying ? 'length' : 'height', cm };
}

const none = (): ZScores => ({ haz: null, waz: null, whz: null, bmiz: null, muacz: null });
const positive = (x: number | null): x is number => x !== null && x > 0;

/** The five scores of one child. A score is `null` when a measurement is missing or outside the growth tables. */
export function scoreChild(child: Child, options: { table?: TableRule; round?: boolean } = {}): Scored {
  const { table = 'age', round = true } = options;
  const { sex, ageDays, months, kg, cm } = child;
  const z = none();
  const cmUsed = positive(cm) ? adjustedHeight(cm, ageDays, child.position, months) : null;
  const out: Scored = { ...child, cmUsed, z };
  if (sex === null || (ageDays !== null && ageDays < 0) || (months !== null && (months < 0 || months >= 60)))
    return out;

  const set = (index: IndexKey, y: number, lms: Lms | null) => {
    if (!lms) return;
    const value = zFromLms(y, lms, index !== 'haz');
    if (Number.isFinite(value)) z[index] = round ? round2(value) : value;
  };
  // Swelling adds water, so a weight says nothing about nutrition.
  const weight = child.oedema ? null : kg;
  if (ageDays !== null) {
    if (cmUsed !== null) set('haz', cmUsed, lmsAt('haz', sex, ageDays));
    if (positive(weight)) set('waz', weight, lmsAt('waz', sex, ageDays));
    if (positive(weight) && cmUsed !== null)
      set('bmiz', weight / (cmUsed / 100) ** 2, lmsAt('bmiz', sex, ageDays));
    if (positive(child.muacMm)) set('muacz', child.muacMm / 10, lmsAt('muacz', sex, ageDays));
  }
  if (positive(weight) && positive(cm)) {
    const row = weightForHeightRow(child, cm, table);
    set('whz', weight, lmsAtHeight(sex, row.cm, row.table));
  }
  return out;
}

export function scoreChildren(children: readonly Child[], options: { table?: TableRule } = {}): Scored[] {
  return children.map((c) => scoreChild(c, options));
}

/** A child with everything unknown except what you give. Whole days are filled in from months and the other way round. */
export function childFrom(known: Partial<Child>): Child {
  const child: Child = {
    row: 0,
    sex: null,
    ageDays: null,
    months: null,
    kg: null,
    cm: null,
    muacMm: null,
    position: null,
    oedema: false,
    cluster: null,
    team: null,
    stratum: null,
    measured: null,
    household: null,
    label: null,
    weighting: 1,
    ...known,
  };
  if (child.months !== null && known.ageDays === undefined && child.months >= 0)
    child.ageDays = ageInDays(child.months);
  if (child.ageDays !== null && known.months === undefined) child.months = child.ageDays / DAYS_PER_MONTH;
  return child;
}
