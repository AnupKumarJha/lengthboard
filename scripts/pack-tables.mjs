// SPDX-License-Identifier: GPL-3.0-or-later
// Turns the WHO growth tables in data/growth into src/core/tables.generated.ts.
// L and M are stored as whole numbers times 10,000 and S times 100,000, then as second differences: the curves are
// smooth, so almost every number becomes a single digit. Nothing is rounded; tests/tables.test.ts compares every value.
import { readFileSync, writeFileSync } from 'node:fs';

const files = {
  length: 'lenanthro',
  weight: 'weianthro',
  bmi: 'bmianthro',
  arm: 'acanthro',
  weightForLength: 'wflanthro',
  weightForHeight: 'wfhanthro',
};
const scales = [1e4, 1e4, 1e5];

const secondDifferences = (values) => {
  let last = 0;
  let step = 0;
  return values.map((v) => {
    const d = v - last;
    const out = d - step;
    last = v;
    step = d;
    return out;
  });
};

const packed = {};
for (const [name, file] of Object.entries(files)) {
  const [head, ...rows] = readFileSync(`data/growth/${file}.txt`, 'utf8')
    .trim()
    .split(/\r?\n/)
    .map((line) => line.split('\t'));
  const lms = ['l', 'm', 's'].map((c) => head.indexOf(c));
  const perUnit = name.startsWith('weightFor') ? 10 : 1;
  packed[name] = ['1', '2'].map((sex) => {
    const own = rows
      .filter((r) => r[0] === sex)
      .map((r) => ({ at: Math.round(Number(r[1]) * perUnit), values: lms.map((c) => Number(r[c])) }))
      .sort((a, b) => a.at - b.at);
    own.forEach((r, i) => {
      if (r.at !== own[0].at + i) throw new Error(`${file}: a row is missing before ${r.at}`);
    });
    const columns = scales.map((scale, c) =>
      secondDifferences(
        own.map((r) => {
          const whole = Math.round(r.values[c] * scale);
          if (whole / scale !== r.values[c])
            throw new Error(`${file}: ${r.values[c]} has more digits than expected`);
          return whole;
        }),
      ).join(' '),
    );
    return [own[0].at, ...columns];
  });
}

writeFileSync(
  'src/core/tables.generated.ts',
  `// SPDX-License-Identifier: GPL-3.0-only
// Made by scripts/pack-tables.mjs from data/growth. Do not edit. See data/SOURCES.md.
/** For each table: boys, then girls, each as [first row, L, M, S] in second differences. */
export type PackedTable = [number, string, string, string][];
export const packed: Record<'${Object.keys(files).join("' | '")}', PackedTable> = ${JSON.stringify(packed)};
`,
);
console.log('src/core/tables.generated.ts written');
