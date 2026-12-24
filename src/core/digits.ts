// SPDX-License-Identifier: GPL-3.0-or-later
/** Last digits. Careful reading spreads them evenly; a tired eye piles them up on 0 and 5. */
import { binomialQuantile, chi2Of, chi2Upper } from './stats.ts';

export interface DigitTest {
  /** How many measurements end in 0, 1, ... 9. */
  counts: number[];
  n: number;
  chi2: number;
  /** Probability of a pile-up at least this uneven by chance. */
  p: number;
  /** Digit preference score, 0 (even) to 100. Not rounded. */
  score: number;
  /** How many end in 0 or 5. By chance, one in five. */
  endIn0or5: number;
}

/** `tenth`: the first decimal (kg, cm). `whole`: the last digit of a whole number (mm). */
export type DigitUnit = 'tenth' | 'whole';

/** The added millionth keeps 70.1, which binary stores a hair low once multiplied by ten, on its own digit. */
export const lastDigit = (value: number, unit: DigitUnit): number =>
  Math.floor((unit === 'tenth' ? value * 10 : value) + 1e-6) % 10;

export function digitTest(counts: readonly number[]): DigitTest | null {
  const n = counts.reduce((a, b) => a + b, 0);
  if (n === 0) return null;
  const chi2 = chi2Of(counts, new Array<number>(10).fill(n / 10));
  return {
    counts: [...counts],
    n,
    chi2,
    p: chi2Upper(chi2, 9),
    score: 100 * Math.sqrt(chi2 / (9 * n)),
    endIn0or5: (counts[0] as number) + (counts[5] as number),
  };
}

/** Tests the last digits of all known values. `null` when there are none. */
export function lastDigits(values: readonly (number | null)[], unit: DigitUnit): DigitTest | null {
  const counts = new Array<number>(10).fill(0);
  for (const v of values) {
    if (v === null || v < 0) continue;
    const d = lastDigit(v, unit);
    counts[d] = (counts[d] as number) + 1;
  }
  return digitTest(counts);
}

/**
 * How many of `n` exact readings can fall on one digit by chance. The band is wide enough that all `rows` lines stay
 * inside it together in 95 of 100 exactly read surveys.
 */
export function chanceBand(n: number, rows = 10): { low: number; high: number } {
  const tail = 0.025 / rows;
  return { low: binomialQuantile(tail, n, 0.1), high: binomialQuantile(1 - tail, n, 0.1) };
}

/** At least 50 values and not one odd digit: the instrument shows even numbers only, so nobody is rounding. */
export function evenOnly(t: DigitTest): boolean {
  return t.n >= 50 && t.counts.every((c, digit) => digit % 2 === 0 || c === 0);
}

/** Share of values written with two or more decimals, 0 to 1. */
export function finerThanTenths(values: readonly (number | null)[]): number {
  const known = values.filter((v): v is number => v !== null);
  if (known.length === 0) return 0;
  return known.filter((v) => Math.abs(v * 10 - Math.round(v * 10)) > 1e-6).length / known.length;
}
