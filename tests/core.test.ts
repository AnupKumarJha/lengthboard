// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCli } from '../src/cli/main.ts';
import {
  analyse,
  childFrom,
  curve,
  evenings,
  guessMapping,
  lmsAtHeight,
  openSheet,
  prepareExperiment,
  readCsv,
  readText,
  round2,
  scoreChild,
  scoreChildren,
  seedFrom,
  sha256Hex,
  tonight,
} from '../src/core/index.ts';
import { kabulCsv } from '../src/data/kabul.generated.ts';
import { twoDistrictsCsv } from '../src/data/two-districts.generated.ts';

describe('WHO growth table packing', () => {
  const files = [
    ['length', 'lenanthro.txt', 1],
    ['weight', 'weianthro.txt', 1],
    ['bmi', 'bmianthro.txt', 1],
    ['arm', 'acanthro.txt', 1],
    ['weightForLength', 'wflanthro.txt', 10],
    ['weightForHeight', 'wfhanthro.txt', 10],
  ] as const;

  for (const [name, file, scale] of files) {
    it(`unpacked ${name} matches ${file} exactly for every row`, () => {
      const text = readFileSync(resolve('data/growth', file), 'utf8').trim();
      const [headerLine, ...lines] = text.split(/\r?\n/);
      const header = (headerLine ?? '').split('\t');
      const lIdx = header.indexOf('l');
      const mIdx = header.indexOf('m');
      const sIdx = header.indexOf('s');
      for (const sex of ['boy', 'girl'] as const) {
        const sexCode = sex === 'boy' ? '1' : '2';
        const c = curve(name, sex);
        let checked = 0;
        for (const line of lines) {
          const cols = line.split('\t');
          if (cols[0] !== sexCode) continue;
          const idx = Math.round(Number(cols[1]) * scale) - c.first;
          expect(c.l[idx]).toBe(Number(cols[lIdx]));
          expect(c.m[idx]).toBe(Number(cols[mIdx]));
          expect(c.s[idx]).toBe(Number(cols[sIdx]));
          checked++;
        }
        expect(checked).toBe(c.l.length);
      }
    });
  }
});

describe('z-score precision and edge cases', () => {
  it('c09: lying 103.1 cm at >= 731 days hits row 102.4 cm exactly', () => {
    const child = childFrom({ sex: 'boy', ageDays: 900, cm: 103.1, kg: 15.0, position: 'lying' });
    const scored = scoreChild(child);
    const exact1024 = scoreChild(
      childFrom({ sex: 'boy', ageDays: 900, cm: 102.4, kg: 15.0, position: 'standing' }),
    );
    expect(scored.cmUsed).toBe(102.4);
    expect(scored.z.whz).toBe(exact1024.z.whz);
    expect(lmsAtHeight('boy', 102.4, 'height')).toEqual(lmsAtHeight('boy', 103.1 - 0.7, 'height'));
  });

  it('round2 rounds exact binary ties to the even last digit', () => {
    expect(round2(0.125)).toBe(0.12);
    expect(round2(0.375)).toBe(0.38);
    expect(round2(-0.125)).toBe(-0.12);
    expect(round2(-0.375)).toBe(-0.38);
    expect(round2(-0.001)).toBe(0);
    expect(Object.is(round2(-0.001), 0)).toBe(true);
  });
});

describe('SHA-256 test vectors', () => {
  const enc = new TextEncoder();
  it('matches NIST FIPS 180-4 vectors for empty, abc, and one million a', () => {
    expect(sha256Hex(enc.encode(''))).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(sha256Hex(enc.encode('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(sha256Hex(enc.encode('a'.repeat(1_000_000)))).toBe(
      'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0',
    );
  });
});

describe('measurement-error experiment on Kabul', () => {
  it('matches spec 3.9 reference curve within 0.25 percentage points', () => {
    const bytes = new TextEncoder().encode(kabulCsv);
    const sheet = readCsv(bytes, 'kabul.csv');
    const opened = openSheet(sheet, guessMapping(sheet));
    const survey = analyse(opened);
    const exp = prepareExperiment(survey.scored, seedFrom(sha256Hex(bytes)), { draws: 64 });
    const checks: [number, number, number][] = [
      [0, 3.57, 5.04],
      [1, 3.95, 5.6],
      [2, 4.6, 6.5],
      [3, 5.4, 7.85],
    ];
    for (const [err, expSurvey, expFixed] of checks) {
      const r = exp(err);
      expect(Math.abs((r.wasting.survey ?? 0) * 100 - expSurvey)).toBeLessThanOrEqual(0.25);
      expect(Math.abs((r.wasting.fixed ?? 0) * 100 - expFixed)).toBeLessThanOrEqual(0.25);
    }
  });
});

describe('two-districts evening regression (District G)', () => {
  it('flags Team 1 from evening 2 across 9 evenings and finishes with score 8 (excellent)', () => {
    const sheet = readText(twoDistrictsCsv, 'two-districts.csv');
    const [header, ...rows] = sheet.rows;
    const areaCol = (header ?? []).indexOf('area');
    const gSheet = {
      ...sheet,
      rows: [header ?? [], ...rows.filter((r) => r[areaCol] === 'District G')],
    };
    const opened = openSheet(gSheet, guessMapping(gSheet));
    expect(opened.blocked).toBe(false);
    const survey = analyse(opened);
    expect(survey.scored.length).toBe(686);
    expect(survey.checks.total).toBe(8);
    expect(survey.checks.band).toBe('excellent');

    const days = evenings(survey.scored);
    expect(days.length).toBe(9);
    const day2 = tonight(survey.scored, 'team', { until: days[1] });
    const t1Day2 = day2.find((u) => u.unit === '1');
    const alike = t1Day2?.findings.find((f) => f.test === 'alike');
    expect(alike?.n).toBe(49);
    expect(alike?.level).toBe('first');
    expect(t1Day2?.findings.some((f) => f.test === 'digitsMuac' && f.level === 'first')).toBe(true);

    const end = tonight(survey.scored, 'team');
    expect(
      end.find((u) => u.unit === '1')?.findings.some((f) => f.test === 'alike' && f.level === 'first'),
    ).toBe(true);
    expect(
      end.find((u) => u.unit === '1')?.findings.some((f) => f.test === 'digitsMuac' && f.level === 'first'),
    ).toBe(true);
    expect(
      end
        .find((u) => u.unit === '10')
        ?.findings.some((f) => f.test === 'digitsHeight' && f.level === 'first'),
    ).toBe(true);
    // Team 7 has three 0 mm MUAC entries that guard G14 turns into missing (n = 185).
    expect(end.find((u) => u.unit === '7')?.findings.find((f) => f.test === 'digitsMuac')?.n).toBe(185);
  });
});

describe('CLI acceptance and exit codes', () => {
  it('reproduces every number of the Kabul check output in spec 5.2', () => {
    const res = runCli(['check', 'data/examples/kabul.csv']);
    expect(res.code).toBe(0);
    expect(res.stdout).toContain('873 rows read, 873 children');
    expect(res.stdout).toContain('f20d2035fd054bb4');
    expect(res.stdout).toContain('-2.91 to 3.09');
    expect(res.stdout).toContain('13 severely wasted children (1.5%)');
    expect(res.stdout).toContain('30 of 840');
    expect(res.stdout).toContain('3.6% (2.5 to 5.1)');
    expect(res.stdout).toContain('44 of 873');
    expect(res.stdout).toContain('5.0% (3.6 to 7.0)');
    expect(res.stdout).toContain('95 of 873');
    expect(res.stdout).toContain('10.9% (8.9 to 13.2)');
    expect(res.stdout).toContain('509 of 818');
    expect(res.stdout).toContain('62.2% (58.6 to 65.7)');
    expect(res.stdout).toContain('233 of 854');
    expect(res.stdout).toContain('27.3% (24.7 to 30.0)');
    expect(res.stdout).toContain('age 3.6 / 5.0, 87 cm 3.3 / 4.8, 85 cm 3.3 / 4.8');
    expect(res.stdout).toContain('total 18 points');
    expect(res.stdout).toContain('cluster 8');
    expect(res.stdout).toContain('17 of 29 end in 0 or 5');
    expect(res.stdout).toContain('cluster 7');
    expect(res.stdout).toContain('SD 1.66, 28 children');
  });

  it('supports French output, zscore, samplesize, tonight, slip, map, and error exit codes', () => {
    const fr = runCli(['check', 'data/examples/kabul.csv', '--lang', 'fr']);
    expect(fr.code).toBe(0);
    expect(fr.stdout).toContain('3,6\u00a0%');
    expect(fr.stdout).toContain('LIRE AVEC PRUDENCE');

    const z = runCli(['zscore', '--sex', 'girl', '--months', '24', '--cm', '77.5', '--kg', '9.1']);
    expect(z.code).toBe(0);
    expect(z.stdout).toContain('haz:     -2.55');

    const ss = runCli([
      'samplesize',
      '--rate',
      '12',
      '--margin',
      '3',
      '--deff',
      '1.6',
      '--clusters',
      '30',
      '--household',
      '6',
      '--under5',
      '18',
      '--nonresponse',
      '5',
    ]);
    expect(ss.code).toBe(0);
    expect(ss.stdout).toContain('children: 785');
    expect(ss.stdout).toContain('households: 850');

    const slip = runCli(['slip', 'data/examples/kabul.csv', '--clusters', '7,8']);
    expect(slip.code).toBe(0);
    expect(slip.stdout).toContain('Measure these children again');

    const map = runCli(['map', 'data/examples/kabul.csv']);
    expect(map.code).toBe(0);
    expect(JSON.parse(map.stdout).columns.kg).toBe(3);

    expect(runCli(['check', 'does-not-exist.csv']).code).toBe(1);
    expect(runCli(['unknown-cmd']).code).toBe(64);
    expect(runCli(['samplesize', '--rate', '10', '--margin', '15']).code).toBe(64);
  });

  it('fast experiment path agrees with general scoreChildren for a single draw', () => {
    const sheet = readText(kabulCsv, 'kabul.csv');
    const opened = openSheet(sheet, guessMapping(sheet));
    const scored = scoreChildren(opened.children);
    const exp = prepareExperiment(scored, 42, { draws: 1 });
    const res = exp(1.5);
    const movedChildren = scored.map((c, i) => ({ ...c, cm: res.heights[i] ?? c.cm }));
    const slow = scoreChildren(movedChildren);
    const fixedWasted = slow.filter((c) => c.z.whz !== null && Math.abs(c.z.whz) <= 5);
    const slowRate = fixedWasted.filter((c) => (c.z.whz ?? 0) < -2).length / fixedWasted.length;
    expect(Math.abs((res.wasting.fixed ?? 0) - slowRate)).toBeLessThan(1e-12);
  });
});
