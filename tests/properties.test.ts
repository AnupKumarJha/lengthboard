// SPDX-License-Identifier: GPL-3.0-or-later
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  beyond,
  childFrom,
  estimate,
  fixedLimits,
  guessMapping,
  lmsAt,
  lmsAtHeight,
  openSheet,
  prepareExperiment,
  ReadError,
  rates,
  readCsv,
  readFile,
  readText,
  remeasureSlip,
  scoreChildren,
  sdValue,
  surveyLimits,
  tonight,
  zFromLms,
} from '../src/core/index.ts';

describe('property-based invariants', () => {
  it('1. z rises monotonically with weight for fixed height and with height for HAZ, also across +/-3', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<'boy' | 'girl'>('boy', 'girl'),
        fc.integer({ min: 650, max: 1150 }),
        fc.double({ min: 4, max: 30, noNaN: true }),
        fc.double({ min: 0.05, max: 5, noNaN: true }),
        (sex, cmTenths, kg, delta) => {
          const lms = lmsAtHeight(sex, cmTenths / 10, 'height');
          if (!lms) return true;
          return zFromLms(kg + delta, lms, true) > zFromLms(kg, lms, true);
        },
      ),
      { numRuns: 100 },
    );

    fc.assert(
      fc.property(
        fc.constantFrom<'boy' | 'girl'>('boy', 'girl'),
        fc.integer({ min: 0, max: 1826 }),
        fc.double({ min: 40, max: 130, noNaN: true }),
        fc.double({ min: 0.1, max: 5, noNaN: true }),
        (sex, day, cm, delta) => {
          const lms = lmsAt('haz', sex, day);
          if (!lms) return true;
          return zFromLms(cm + delta, lms, false) > zFromLms(cm, lms, false);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('2. sdValue(lms, k) inverts zFromLms for k in -3..3', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<'boy' | 'girl'>('boy', 'girl'),
        fc.integer({ min: 91, max: 1826 }),
        fc.constantFrom(-3, -2, -1, 0, 1, 2, 3),
        (sex, day, k) => {
          const lms = lmsAt('waz', sex, day);
          if (!lms) return true;
          const y = sdValue(lms, k);
          return Math.abs(zFromLms(y, lms, true) - k) < 1e-11;
        },
      ),
      { numRuns: 100 },
    );
  });

  it('3. scoring and rates do not depend on row order or cluster/team names', () => {
    const childArb = fc.record({
      sex: fc.constantFrom<'boy' | 'girl'>('boy', 'girl'),
      months: fc.integer({ min: 6, max: 59 }),
      kg: fc.double({ min: 5, max: 22, noNaN: true }).map((x) => Math.round(x * 10) / 10),
      cm: fc.double({ min: 60, max: 112, noNaN: true }).map((x) => Math.round(x * 10) / 10),
      cluster: fc.integer({ min: 1, max: 6 }).map(String),
      team: fc.integer({ min: 1, max: 3 }).map(String),
    });
    fc.assert(
      fc.property(fc.array(childArb, { minLength: 20, maxLength: 50 }), (raw) => {
        const list = raw.map((r, i) => childFrom({ ...r, row: i + 2 }));
        const rev = [...list]
          .reverse()
          .map((c) => ({ ...c, cluster: `cl_${c.cluster}`, team: `tm_${c.team}` }));
        const r1 = rates(scoreChildren(list));
        const r2 = rates(scoreChildren(rev));
        return r1.every((a, i) => {
          const b = r2[i];
          if (!a.estimate && !b?.estimate) return true;
          if (!a.estimate || !b?.estimate) return false;
          return (
            Math.abs(a.estimate.rate - b.estimate.rate) < 1e-12 &&
            Math.abs(a.estimate.se - b.estimate.se) < 1e-12
          );
        });
      }),
      { numRuns: 25 },
    );
  });

  it('4. multiplying all sampling weights by a positive constant changes nothing', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            x: fc.constantFrom(0, 1),
            weight: fc.double({ min: 0.1, max: 10, noNaN: true }),
            cluster: fc.integer({ min: 1, max: 8 }).map(String),
          }),
          { minLength: 24, maxLength: 60 },
        ),
        fc.double({ min: 0.01, max: 100, noNaN: true }),
        (rows, scale) => {
          const a = estimate(rows.map((r) => ({ ...r, stratum: null, inDomain: true })));
          const b = estimate(
            rows.map((r) => ({ ...r, weight: r.weight * scale, stratum: null, inDomain: true })),
          );
          if (!a || !b) return true;
          return (
            Math.abs(a.rate - b.rate) < 1e-12 &&
            Math.abs(a.se - b.se) < 1e-12 &&
            (a.deff === null || b.deff === null || Math.abs(a.deff - b.deff) < 1e-11)
          );
        },
      ),
      { numRuns: 40 },
    );
  });

  it('5. logit interval lies in [0,1], contains the rate, and narrows when clusters are duplicated', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            x: fc.constantFrom(0, 1),
            cluster: fc.integer({ min: 1, max: 10 }).map(String),
          }),
          { minLength: 30, maxLength: 60 },
        ),
        (rows) => {
          const obs = rows.map((r) => ({
            x: r.x,
            weight: 1,
            cluster: r.cluster,
            stratum: null,
            inDomain: true,
          }));
          const a = estimate(obs);
          if (!a?.interval) return true;
          if (
            !(a.interval[0] >= 0 && a.interval[0] <= a.rate && a.rate <= a.interval[1] && a.interval[1] <= 1)
          ) {
            return false;
          }
          const doubled = [...obs, ...obs.map((r) => ({ ...r, cluster: `${r.cluster}_copy` }))];
          const b = estimate(doubled);
          if (!b?.interval) return true;
          return b.interval[1] - b.interval[0] <= a.interval[1] - a.interval[0] + 1e-12;
        },
      ),
      { numRuns: 40 },
    );
  });

  it('6. design effect is exactly 1 when every child is its own cluster with weight 1', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(0, 1), { minLength: 10, maxLength: 80 }), (xs) => {
        if (xs.every((x) => x === 0) || xs.every((x) => x === 1)) return true;
        const e = estimate(xs.map((x) => ({ x, weight: 1, cluster: null, stratum: null, inDomain: true })));
        return e !== null && e.deff !== null && Math.abs(e.deff - 1) < 1e-12;
      }),
      { numRuns: 50 },
    );
  });

  it('7. analysed children + excluded rows always equals rowsRead', () => {
    const rowArb = fc.oneof(
      fc.constant(['', '', '', '', '']),
      fc
        .record({
          sex: fc.constantFrom('1', '2', '', 'x'),
          age: fc.constantFrom('3', '12', '36', '65', ''),
          kg: fc.constantFrom('10.2', '12.4', '', '999'),
          cm: fc.constantFrom('80.5', '95.0', '50.0', ''),
        })
        .map((r) => ['1', r.sex, r.age, r.kg, r.cm]),
    );
    fc.assert(
      fc.property(fc.array(rowArb, { minLength: 1, maxLength: 40 }), (dataRows) => {
        const sheet = {
          name: 'test',
          firstRow: 1,
          merged: false,
          rows: [['cluster', 'sex', 'age', 'weight', 'height'], ...dataRows.map((r) => [...r])],
        };
        const opened = openSheet(sheet, guessMapping(sheet));
        if (opened.guards.some((g) => g.id === 'G01')) return true;
        return opened.children.length + opened.excluded.length === opened.rowsRead;
      }),
      { numRuns: 50 },
    );
  });

  it('8. readFile never throws anything except ReadError on random bytes, and CSV round-trips in EN/FR', () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 0, maxLength: 256 }), (bytes) => {
        try {
          readFile(bytes, 'random.bin');
          return true;
        } catch (e) {
          return e instanceof ReadError;
        }
      }),
      { numRuns: 100 },
    );

    fc.assert(
      fc.property(
        fc.constantFrom<'en' | 'fr'>('en', 'fr'),
        fc.array(
          fc.record({
            sex: fc.constantFrom('1', '2'),
            age: fc.integer({ min: 6, max: 59 }),
            kg: fc.integer({ min: 60, max: 200 }).map((n) => n / 10),
            cm: fc.integer({ min: 650, max: 1100 }).map((n) => n / 10),
          }),
          { minLength: 5, maxLength: 20 },
        ),
        (style, rows) => {
          const sep = style === 'fr' ? ';' : ',';
          const fmt = (x: number) => (style === 'fr' ? x.toFixed(1).replace('.', ',') : x.toFixed(1));
          const text = [
            ['cluster', 'sex', 'age', 'weight', 'height'].join(sep),
            ...rows.map((r, i) =>
              [String((i % 3) + 1), r.sex, String(r.age), fmt(r.kg), fmt(r.cm)].join(sep),
            ),
          ].join('\n');
          const sheet = readCsv(new TextEncoder().encode(text), 'rt.csv');
          const opened = openSheet(sheet, guessMapping(sheet));
          return (
            opened.children.length === rows.length &&
            opened.children.every((c, i) => c.kg === rows[i]?.kg && c.cm === rows[i]?.cm)
          );
        },
      ),
      { numRuns: 30 },
    );
  });

  it('9. tonight levels never change when renaming an unrelated unit, and units under 20 are never judged', () => {
    const base = Array.from({ length: 55 }, (_, i) =>
      childFrom({
        row: i + 2,
        sex: i % 2 === 0 ? 'boy' : 'girl',
        months: 12 + (i % 40),
        kg: 9.5 + (i % 5),
        cm: i < 25 ? 80.0 : 80.1 + (i % 9) * 0.1,
        team: i < 25 ? 'A' : i < 45 ? 'B' : 'C',
      }),
    );
    const scored = scoreChildren(base);
    const t1 = tonight(scored, 'team');
    expect(t1.find((u) => u.unit === 'C')?.tooFew).toBe(true);
    expect(t1.find((u) => u.unit === 'C')?.findings).toEqual([]);

    const renamed = scored.map((c) => (c.team === 'B' ? { ...c, team: 'Zeta' } : c));
    const t2 = tonight(renamed, 'team');
    expect(t1.find((u) => u.unit === 'A')?.findings).toEqual(t2.find((u) => u.unit === 'A')?.findings);
  });

  it('10. slip contains every flagged child in scope, never exposes measurements, and is repeatable by seed', () => {
    const rows = Array.from({ length: 40 }, (_, i) =>
      childFrom({
        row: i + 2,
        sex: i % 2 === 0 ? 'boy' : 'girl',
        months: 24,
        kg: i === 5 ? 3.2 : 12.0,
        cm: i === 12 ? 120.0 : 86.0,
        cluster: String((i % 4) + 1),
      }),
    );
    const scored = scoreChildren(rows);
    const scope = scored.map((c) => c.row);
    const a = remeasureSlip(scored, scope, 98765);
    const b = remeasureSlip(scored, scope, 98765);
    expect(a).toEqual(b);

    const rules = [surveyLimits(scored), fixedLimits()];
    const flaggedRows = scored
      .filter((c) =>
        (['haz', 'waz', 'whz'] as const).some((k) => rules.some((lim) => beyond(c.z[k], k, lim))),
      )
      .map((c) => c.row);
    const slipRows = new Set(a.slip.map((r) => r.row));
    for (const fr of flaggedRows) expect(slipRows.has(fr)).toBe(true);
    for (const r of a.slip) {
      expect('kg' in r).toBe(false);
      expect('cm' in r).toBe(false);
      expect('muacMm' in r).toBe(false);
    }
  });

  it('11. fast experiment path equals general scoreChild path for arbitrary small surveys', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5000 }),
        fc.double({ min: 0.2, max: 2.5, noNaN: true }).map((x) => Math.round(x * 10) / 10),
        (seed, err) => {
          const kids = Array.from({ length: 25 }, (_, i) =>
            childFrom({
              row: i + 2,
              sex: i % 2 === 0 ? 'boy' : 'girl',
              months: 10 + i * 2,
              kg: 8 + (i % 7) * 1.1,
              cm: 72 + i * 1.4,
            }),
          );
          const scored = scoreChildren(kids);
          const fast = prepareExperiment(scored, seed, { draws: 1 })(err);
          const slow = scoreChildren(scored.map((c, i) => ({ ...c, cm: fast.heights[i] ?? c.cm })));
          const kept = slow.filter((c) => c.z.whz !== null && Math.abs(c.z.whz) <= 5);
          const rate = kept.length ? kept.filter((c) => (c.z.whz ?? 0) < -2).length / kept.length : null;
          return rate === null
            ? fast.wasting.fixed === null
            : Math.abs((fast.wasting.fixed ?? 0) - rate) < 1e-12;
        },
      ),
      { numRuns: 30 },
    );
  });
});

// Keep readText imported & exercised
void readText;
