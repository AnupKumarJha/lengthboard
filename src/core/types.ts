// SPDX-License-Identifier: GPL-3.0-or-later
/** The words every other file uses. Missing is always `null`; NaN never leaves the library. */

export type Sex = 'boy' | 'girl';
export type Position = 'lying' | 'standing';

/** Height-for-age, weight-for-age, weight-for-height, BMI-for-age, arm-circumference-for-age. */
export type IndexKey = 'haz' | 'waz' | 'whz' | 'bmiz' | 'muacz';

/** `survey`: limits around this survey's own average (SMART rule). `fixed`: the same limits everywhere (WHO rule). */
export type LimitRule = 'survey' | 'fixed';

/**
 * Which weight-for-height table a child belongs to.
 * `age`: the length table under 731 days (WHO rule). `recorded`: as the child was measured, when the file says so.
 * `87` and `85`: the length table under that many centimetres.
 */
export type TableRule = 'age' | 'recorded' | 85 | 87;

export interface Child {
  /** Row number in the user's file, as a spreadsheet shows it: the first row is 1 and the header counts. */
  row: number;
  sex: Sex | null;
  /** Whole days. `null` with `months` known means the age is too coarse for height- and weight-for-age. */
  ageDays: number | null;
  /** Decimal months. */
  months: number | null;
  kg: number | null;
  cm: number | null;
  muacMm: number | null;
  position: Position | null;
  /** Swelling of both feet. */
  oedema: boolean;
  cluster: string | null;
  team: string | null;
  stratum: string | null;
  /** The day of measurement, YYYY-MM-DD. */
  measured: string | null;
  /** Household number, only if the user mapped such a column. */
  household: string | null;
  /** Child number, only if the user mapped such a column. */
  label: string | null;
  /** Sampling weight; 1 when the survey has none. */
  weighting: number;
}

/** All rounded to two decimals, as the reference programs do, unless asked otherwise. */
export type ZScores = Record<IndexKey, number | null>;

export interface Scored extends Child {
  /** Length or height after the 0.7 cm correction for a child measured in the other position. */
  cmUsed: number | null;
  z: ZScores;
}

/** A survey may restart cluster numbering within each stratum. Use the same units in checks and on slips. */
export function clusterName(c: Pick<Child, 'stratum' | 'cluster'>): string | null {
  if (c.cluster === null || c.stratum === null) return c.cluster;
  return [c.stratum, c.cluster].map((part) => part.replaceAll('/', '//')).join(' / ');
}
