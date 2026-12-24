// SPDX-License-Identifier: GPL-3.0-or-later
/** A table as it stands in the file: text only, nothing interpreted yet. */

export interface Sheet {
  name: string;
  /** Every row, also the empty ones, so that row numbers stay those a spreadsheet shows. */
  rows: string[][];
  /** The spreadsheet number of `rows[0]`. */
  firstRow: number;
  /** Some cells were merged. Their value is repeated in every cell they covered. */
  merged: boolean;
  /** A hidden sheet of a workbook. */
  hidden?: boolean;
}

// Sparse sheets can occupy far more space than their file on disk.
export const MAX_INPUT_BYTES = 32 * 1024 * 1024;
export const MAX_GRID_ROWS = 60_000;
export const MAX_GRID_COLUMNS = 1024;
export const MAX_GRID_CELLS = 2_000_000;

export type ReadProblem = 'empty' | 'not-a-table' | 'old-or-locked' | 'too-large' | 'damaged';

/** A file that cannot be read. `problem` says what is wrong; the words for people are in src/words. */
export class ReadError extends Error {
  readonly problem: ReadProblem;
  constructor(problem: ReadProblem) {
    super(`Cannot read this file: ${problem}`);
    this.name = 'ReadError';
    this.problem = problem;
  }
}

export const isBlankRow = (row: readonly string[]): boolean => row.every((cell) => cell.trim() === '');

/** Drops empty rows at the end, which spreadsheets like to add. */
export function withoutTrailingBlanks(rows: string[][]): string[][] {
  let end = rows.length;
  while (end > 0 && isBlankRow(rows[end - 1] as string[])) end--;
  return rows.slice(0, end);
}
