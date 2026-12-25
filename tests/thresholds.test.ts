// SPDX-License-Identifier: GPL-3.0-or-later
/** Both sides of every edge. A cut-off that moves by one step has to break a line here. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  analyse,
  bandFor,
  type CheckKey,
  caseOf,
  childFrom,
  childrenInArea,
  estimate,
  fixedLimits,
  guessMapping,
  openSheet,
  planWarnings,
  pointsFor,
  type Rate,
  readText,
  type Scored,
  sampleForRate,
  severityClass,
  tonight,
} from '../src/core/index.ts';

const HEADER = 'cluster,team,sex,age,weight,height,muac,oedema,date';
const open = (rows: string[], header = HEADER) => {
  const sheet = readText([header, ...rows].join('\n'));
  return openSheet(sheet, guessMapping(sheet));
};
/** Ordinary children: heights from 70 to 100 cm with weights close to the median, every last digit used equally. */
/** Months at which children are about this tall. */
const ageAt = (cm: number) => Math.round(8 + 0.8 * (cm - 70) + 0.014 * (cm - 70) ** 2);
const ordinary = (n: number, change: (i: number) => Partial<Record<string, string | number>> = () => ({})) =>
  Array.from({ length: n }, (_, i) => {
    const cm = 70 + (i % 30) + (i % 10) / 10;
    const c: Record<string, string | number> = {
      cluster: 1 + (i % 6),
      team: 1 + (i % 3),
      sex: 1 + (i % 2),
      age: ageAt(cm),
      weight: (0.24 * cm - 8.3 + (i % 7) / 10).toFixed(1),
      height: cm.toFixed(1),
      muac: 130 + (i % 30),
      oedema: 'n',
      date: `2026-12-0${1 + (i % 3)}`,
      ...change(i),
    };
    return HEADER.split(',')
      .map((k) => c[k])
      .join(',');
  });
const guard = (rows: string[], id: string) => open(rows).guards.find((g) => g.id === id);

describe('points and bands of the ten checks', () => {
  const edges: [CheckKey, [number, number][]][] = [
    [
      'flagged',
      [
        [2.5, 0],
        [2.51, 5],
        [5, 5],
        [5.01, 10],
        [7.5, 10],
        [7.51, 20],
      ],
    ],
    [
      'sexRatio',
      [
        [0.101, 0],
        [0.1, 2],
        [0.051, 2],
        [0.05, 4],
        [0.0011, 4],
        [0.001, 10],
      ],
    ],
    [
      'ageRatio',
      [
        [0.101, 0],
        [0.1, 2],
        [0.051, 2],
        [0.05, 4],
        [0.0011, 4],
        [0.001, 10],
      ],
    ],
    [
      'digitsWeight',
      [
        [7.49, 0],
        [7.5, 2],
        [12.49, 2],
        [12.5, 4],
        [20.49, 4],
        [20.5, 10],
      ],
    ],
    [
      'digitsHeight',
      [
        [7.49, 0],
        [7.5, 2],
        [12.49, 2],
        [12.5, 4],
        [20.49, 4],
        [20.5, 10],
      ],
    ],
    [
      'digitsMuac',
      [
        [7.49, 0],
        [7.5, 2],
        [12.49, 2],
        [12.5, 4],
        [20.49, 4],
        [20.5, 10],
      ],
    ],
    [
      'spread',
      [
        [1.09, 0],
        [1.1, 5],
        [1.149, 5],
        [1.15, 10],
        [1.199, 10],
        [1.2, 20],
      ],
    ],
    [
      'spread',
      [
        [0.91, 0],
        [0.9, 5],
        [0.851, 5],
        [0.85, 10],
        [0.801, 10],
        [0.8, 20],
      ],
    ],
    [
      'skew',
      [
        [0.199, 0],
        [0.2, 1],
        [-0.399, 1],
        [0.4, 3],
        [0.599, 3],
        [-0.6, 5],
      ],
    ],
    [
      'kurtosis',
      [
        [0.199, 0],
        [0.2, 1],
        [-0.399, 1],
        [0.4, 3],
        [0.599, 3],
        [-0.6, 5],
      ],
    ],
    [
      'clumping',
      [
        [0.051, 0],
        [0.05, 1],
        [0.011, 1],
        [0.01, 3],
        [0.0011, 3],
        [0.001, 5],
      ],
    ],
  ];
  it.each(edges)('%s', (key, list) => {
    for (const [value, points] of list) expect(pointsFor(key, value), `${key} ${value}`).toBe(points);
  });
  it('total', () => {
    expect([9, 10, 14, 15, 24, 25].map(bandFor)).toEqual([
      'excellent',
      'good',
      'good',
      'acceptable',
      'acceptable',
      'problematic',
    ]);
  });
  it('public-health levels', () => {
    const names = ['very low', 'low', 'medium', 'high', 'very high'];
    for (const [key, cuts] of [
      ['wasting', [2.5, 5, 10, 15]],
      ['stunting', [2.5, 10, 20, 30]],
    ] as const)
      cuts.forEach((cut, i) => {
        expect(severityClass(key, cut - 0.01)).toBe(names[i]);
        expect(severityClass(key, cut)).toBe(names[i + 1]);
      });
  });
});

describe('who counts as a case', () => {
  const child = (over: Partial<Scored>): Scored => ({
    ...childFrom({ sex: 'boy', months: 24 }),
    cmUsed: null,
    z: { haz: null, waz: null, whz: null, bmiz: null, muacz: null },
    ...over,
  });
  const z = (whz: number) => child({ z: { haz: whz, waz: whz, whz, bmiz: null, muacz: null } });
  const fixed = fixedLimits();
  it('arm circumference: 114 severe, 115 and 124 moderate, 125 neither', () => {
    const read = (mm: number) =>
      (['all', 'moderate', 'severe'] as const).map((s) =>
        caseOf(child({ muacMm: mm }), 'wastingArm', s, fixed),
      );
    expect(read(114)).toEqual([1, 0, 1]);
    expect(read(115)).toEqual([1, 1, 0]);
    expect(read(124)).toEqual([1, 1, 0]);
    expect(read(125)).toEqual([0, 0, 0]);
  });
  it('z-scores: exactly -2 and exactly -3 are not below', () => {
    for (const key of ['wasting', 'stunting', 'underweight'] as const) {
      expect([z(-2), z(-2.01)].map((c) => caseOf(c, key, 'all', fixed))).toEqual([0, 1]);
      expect([z(-3), z(-3.01)].map((c) => caseOf(c, key, 'severe', fixed))).toEqual([0, 1]);
    }
  });
  it('the referral list holds 114 mm and oedema, not 115 mm', () => {
    const rows = ordinary(12, (i) => ({
      muac: [114, 115, 124, 125][i] ?? 140,
      oedema: i === 6 ? 'y' : 'n',
    }));
    expect(analyse(open(rows)).urgentRows).toEqual([2, 8]);
  });
  it('no case among n children: the bound is the one that n empty draws give in 1 of 40 surveys', () => {
    const none = estimate(
      Array.from({ length: 100 }, () => ({
        x: 0 as const,
        weight: 1,
        cluster: null,
        stratum: null,
        inDomain: true,
      })),
    ) as NonNullable<Rate['estimate']>;
    expect(none.upperIfNone).toBeCloseTo(1 - 0.025 ** (1 / 100), 10);
  });
});

describe('planner edges', () => {
  it('a population counts as small under 10,000 children', () => {
    const at = (population: number) => sampleForRate({ rate: 12, margin: 3, population });
    const endless = sampleForRate({ rate: 12, margin: 3 });
    expect(at(10_000)).toBe(endless);
    expect(at(9_999)).toBeLessThan(endless);
    expect(at(childrenInArea(9_000, 20))).toBeLessThan(at(9_999));
  });
  it('warns about a design effect that lost its decimal sign', () => {
    expect([0.99, 1, 5, 5.01, 16].map((deff) => planWarnings({ deff })[0] ?? null)).toEqual([
      'deff-below-one',
      null,
      null,
      'deff-very-high',
      'deff-very-high',
    ]);
  });
});

describe('guard edges', () => {
  it('a clean file raises no question', () => {
    expect(open(ordinary(60)).guards.filter((g) => g.level === 'stop')).toEqual([]);
  });
  it.each([
    [7.9, 'stop'],
    [8, 'note'],
    [26, 'note'],
    [26.1, 'stop'],
    [79, 'stop'],
    [80, 'note'],
    [260, 'note'],
    [261, 'stop'],
  ] as const)('G04: a whole column with median %d is a %s', (muac, level) => {
    expect(
      guard(
        ordinary(20, () => ({ muac })),
        'G04',
      )?.level,
    ).toBe(level);
  });
  it('G13: duplicates stop above 5 in 100 rows', () => {
    const base = ordinary(100, (i) => ({
      height: (66 + i * 0.3).toFixed(1),
      weight: (7 + i * 0.09).toFixed(1),
    }));
    const copies = (n: number) => [...base.slice(0, 100 - n), ...base.slice(0, n)];
    expect(guard(copies(5), 'G13')).toBeUndefined();
    expect(guard(copies(5), 'G12')?.count).toBe(5);
    expect(guard(copies(6), 'G13')?.level).toBe('stop');
  });
  it.each([
    ['G19', '7 . 3'],
    ['G14', '112'],
  ] as const)('%s: lost weights stop above 5 in 100, and are listed below that', (id, bad) => {
    const lose = (n: number) => ordinary(100, (i) => (i < n ? { weight: bad } : {}));
    const few = guard(lose(5), id);
    expect(few).toMatchObject({ level: 'note', rows: [2, 3, 4, 5, 6], count: 5 });
    expect(guard(lose(6), id)).toMatchObject({ level: 'stop', count: 6, repair: { kind: 'confirm', id } });
    // Two bad cells in a very small file are a note, not a stop.
    expect(
      guard(
        ordinary(20, (i) => (i < 2 ? { weight: bad } : {})),
        id,
      )?.level,
    ).toBe('note');
  });
  it('G17: more than 20% impossible scores stop the analysis', () => {
    const wrong = (n: number) => ordinary(100, (i) => (i < n ? { weight: 25 } : {}));
    expect(guard(wrong(20), 'G17')).toBeUndefined();
    expect(guard(wrong(21), 'G17')?.level).toBe('stop');
  });
  it('G05b: asks when swapping boys and girls explains more than half a standard error, not at five', () => {
    // Coded girls taller than coded boys, the wrong way round for real children, by a growing amount.
    const evidence = (cmTaller: number) =>
      guard(
        ordinary(300, (i) => {
          const cm = 70 + (i % 30) + (i % 10) / 10 + (i % 2 ? cmTaller : 0) + ((i * 7) % 13) / 2 - 3;
          return { age: ageAt(70 + (i % 30)), height: cm.toFixed(1) };
        }),
        'G05b',
      )?.facts.evidence as number | undefined;
    const asked = [-2, -1, 0, 0.2, 0.4, 0.6, 0.8, 1].map(evidence);
    expect(asked[0]).toBeUndefined();
    const values = asked.filter((v) => v !== undefined);
    expect(values.length).toBeGreaterThan(2);
    for (const v of values) expect(v).toBeGreaterThan(0.5);
    expect(Math.min(...values)).toBeLessThan(2);
  });
});

describe('Tonight edges', () => {
  it('judges a unit from 20 children on, and gives the plain count below that', () => {
    const team = (n: number) =>
      tonight(analyse(open(ordinary(n, () => ({ team: 1, height: '80.5' })))).scored, 'team')[0];
    expect(team(19)).toMatchObject({
      tooFew: true,
      findings: [],
      rounded: { of: 'height', count: 19, n: 19 },
    });
    expect(team(20)?.tooFew).toBe(false);
  });
  it('marks "look here first" only below 5% after the adjustment, and "could be chance" only below 5% before it', () => {
    const { scored } = analyse(
      open(
        readFileSync('data/examples/kabul.csv', 'utf8').trim().split(/\r?\n/).slice(1),
        'psu,age,sex,weight,height,muac,oedema,haz,waz,whz,flag',
      ),
    );
    const all = tonight(scored, 'cluster').flatMap((u) => u.findings);
    for (const f of all) {
      if (f.level === 'first') expect(f.adjusted).toBeLessThan(0.05);
      if (f.level === 'maybe') {
        expect(f.p).toBeLessThan(0.05);
        expect(f.adjusted).toBeGreaterThanOrEqual(0.05);
      }
    }
    // The file holds findings between the two lines, so neither may drift without a mark changing its name.
    expect(all.some((f) => f.level === 'first')).toBe(true);
    expect(all.some((f) => f.level === 'maybe' && f.adjusted < 0.5)).toBe(true);
    expect(all.some((f) => f.level === 'quiet' && f.p >= 0.05 && f.p < 0.1)).toBe(true);
  });
});
