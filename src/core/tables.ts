// SPDX-License-Identifier: GPL-3.0-or-later
import { type PackedTable, packed } from './tables.generated.ts';
import type { Sex } from './types.ts';

/** One curve: L, M and S for each row. Row 0 of the arrays is `first` (a day of age, or a height in tenths of a cm). */
export interface Curve {
  first: number;
  l: Float64Array;
  m: Float64Array;
  s: Float64Array;
}
export type TableName = keyof typeof packed;

function unpackColumn(text: string, scale: number): Float64Array {
  let value = 0;
  let step = 0;
  return Float64Array.from(text.split(' '), (d) => {
    step += Number(d);
    value += step;
    // Dividing two whole numbers gives exactly the double nearest to the printed decimal.
    return value / scale;
  });
}

const unpack = (table: PackedTable): Curve[] =>
  table.map(([first, l, m, s]) => ({
    first,
    l: unpackColumn(l, 1e4),
    m: unpackColumn(m, 1e4),
    s: unpackColumn(s, 1e5),
  }));

const ready = new Map<TableName, Curve[]>();

/** The WHO growth table for one sex, unpacked on first use. */
export function curve(name: TableName, sex: Sex): Curve {
  let both = ready.get(name);
  if (!both) {
    both = unpack(packed[name]);
    ready.set(name, both);
  }
  return both[sex === 'boy' ? 0 : 1] as Curve;
}
