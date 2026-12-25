// SPDX-License-Identifier: GPL-3.0-or-later
/** What the reader may not do: lose a value, a child or a column without saying so. Files built from the Kabul survey. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { runCli } from '../src/cli/main.ts';
import {
  analyse,
  applyRepair,
  digitStory,
  flaggedRowsToCsv,
  guessMapping,
  lastDigits,
  openSheet,
  readText,
  setAside,
  toIsoDate,
  tonight,
} from '../src/core/index.ts';

const dir = mkdtempSync(join(tmpdir(), 'lengthboard-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const [kabulHeader = '', ...kabulRows] = readFileSync('data/examples/kabul.csv', 'utf8')
  .trim()
  .split(/\r?\n/);
const COL = { cluster: 0, age: 1, sex: 2, weight: 3, height: 4, muac: 5, oedema: 6 };
/** Kabul with cells changed, and extra columns at the end. Row 2 is the first child. */
function kabul(change: (cells: string[], row: number) => void, extra: string[] = []): string {
  const rows = kabulRows.map((line, i) => {
    const cells = [...line.split(','), ...extra.map(() => '')];
    change(cells, i + 2);
    return cells.join(',');
  });
  return [[kabulHeader, ...extra].join(','), ...rows].join('\n');
}
const TEAM = 11;
const save = (name: string, text: string): string => {
  const path = join(dir, name);
  writeFileSync(path, text);
  return path;
};
const open = (text: string) => {
  const sheet = readText(text);
  const mapping = guessMapping(sheet);
  return { sheet, mapping, opened: openSheet(sheet, mapping) };
};

describe('Tonight never gives the all-clear for children nobody examined', () => {
  it('stops when --until or --day needs a date the file does not have', () => {
    for (const args of [
      ['tonight', '--until'],
      ['slip', '--day'],
    ]) {
      const res = runCli([args[0] as string, 'data/examples/kabul.csv', args[1] as string, '2023-12-03']);
      expect(res.code).toBe(2);
      expect(res.stdout).toBe('');
      expect(res.stderr).toContain('No survey date column');
    }
  });
  it('stops when the evening lies before the first day', () => {
    const res = runCli(['tonight', 'data/examples/two-districts.csv', '--until', '2020-01-01']);
    expect(res.code).toBe(2);
    expect(res.stderr).toMatch(/No child was measured up to 2020-01-01. The file covers 2023-/);
  });
  it('prints the plain count for teams under 20 children', () => {
    const six = kabul(
      (c, row) => {
        c[COL.cluster] = '1';
        c[TEAM] = String(1 + (row % 6));
        c[COL.height] = `${Math.round(Number(c[COL.height]))}.0`;
      },
      ['team'],
    );
    const res = runCli(['tonight', save('few.csv', six.split('\n').slice(0, 91).join('\n'))]);
    expect(res.stdout).not.toMatch(/nothing stands out/i);
    expect(res.stdout).toContain('90 children · 6 teams');
    expect(res.stdout).toContain('team 4      15 of 15 heights end in 0 or 5; chance gives about 3.');
  });
  it('keeps only the evenings up to --until, and names the evening itself', () => {
    const res = runCli(['tonight', 'data/examples/two-districts.csv', '--until', '2023-12-03']);
    const all = runCli(['tonight', 'data/examples/two-districts.csv']);
    const n = Number(/(\d+) children/.exec(res.stdout)?.[1]);
    const { sheet, mapping } = open(readFileSync('data/examples/two-districts.csv', 'utf8'));
    const own = openSheet(sheet, mapping).children.filter((c) => (c.measured ?? '9') <= '2023-12-03');
    expect(n).toBe(own.length);
    expect(n).toBeLessThan(Number(/(\d+) children/.exec(all.stdout)?.[1]));
  });
  it('shows a corrected team its own evening beside the count since the first day', () => {
    const text = kabul(
      (c, row) => {
        const day = 1 + (Math.floor(row / 6) % 3);
        c[TEAM] = String(1 + (row % 6));
        c[TEAM + 1] = `2026-12-0${day}`;
        if (row % 6 === 0)
          c[COL.height] =
            `${Math.trunc(Number(c[COL.height]))}.${day < 3 ? 0 : 1 + (Math.floor(row / 18) % 4)}`;
      },
      ['team', 'survey date'],
    );
    const res = runCli(['tonight', save('fixed.csv', text), '--until', '2026-12-03']);
    expect(res.stdout).toMatch(/team 1 +heights: \d+ of 145 end in 0 or 5 \(this evening alone: 0 of 4\d\)/);
  });
});

describe('mixed units', () => {
  // Row 851 is 102 mm in the published file. Written as 10.2 it used to leave the referral list without a word.
  const cm = kabul((c, row) => {
    if (row % 6 === 851 % 6) c[COL.muac] = (Number(c[COL.muac]) / 10).toFixed(1);
  });
  it('G04 stops, repairs only the rows in centimetres, and the referral list is whole again', () => {
    const { sheet, mapping, opened } = open(cm);
    const g = opened.guards.find((x) => x.id === 'G04');
    expect(g).toMatchObject({ level: 'stop', facts: { kind: 'mixed' } });
    expect(g?.rows).toContain(851);
    if (!g?.repair) throw new Error('no repair');
    const before = analyse(open(kabul(() => {})).opened);
    const after = analyse(openSheet(sheet, applyRepair(mapping, g.repair)));
    expect(after.urgentRows).toEqual(before.urgentRows);
    expect(after.urgentRows).toContain(851);
    expect(after.scored.map((c) => c.muacMm)).toEqual(before.scored.map((c) => c.muacMm));
  });
  it('left out instead, the lost readings are listed beside the referral list', () => {
    const res = runCli(['tonight', save('cm.csv', cm), '--accept', 'G04=missing,G14']);
    expect(res.stdout).toMatch(/14\d arm readings could not be used, so this reminder says nothing about/);
  });
  it('G03 does the same for grams among kilograms', () => {
    const g = kabul((c, row) => {
      if (row % 5 === 0) c[COL.weight] = String(Math.round(Number(c[COL.weight]) * 1000));
    });
    const { sheet, mapping, opened } = open(g);
    const hit = opened.guards.find((x) => x.id === 'G03');
    expect(hit).toMatchObject({ level: 'stop', facts: { kind: 'mixed' } });
    if (!hit?.repair) throw new Error('no repair');
    const fixed = openSheet(sheet, applyRepair(mapping, hit.repair)).children.map((c) => c.kg?.toFixed(1));
    expect(fixed).toEqual(open(kabul(() => {})).opened.children.map((c) => c.kg?.toFixed(1)));
  });
  it('the command line says what is in doubt, where, and what to type', () => {
    const path = save('cm.csv', cm);
    const res = runCli(['check', path]);
    expect(res.code).toBe(2);
    expect(res.stderr).toMatch(/arm readings look like centimetres/);
    expect(res.stderr).toContain('--accept G04');
    expect(res.stderr).toMatch(/Rows: \d+, /);
    expect(runCli(['check', path, '--accept', 'G04']).code).toBe(0);
    expect(runCli(['check', path, '--accept', 'G04=yes']).stderr).toContain('takes: G04, G04=missing');
    expect(runCli(['check', path, '--accept', 'G02']).code).toBe(64);
  });
});

describe('cells that cannot be read', () => {
  const spaced = (every: number) =>
    kabul((c, row) => {
      if (row % every === 0) c[COL.weight] = (c[COL.weight] as string).replace('.', ' . ');
    });
  it('stop when many, and show up in check and batch when few', () => {
    expect(open(spaced(5)).opened.guards.find((g) => g.id === 'G19')).toMatchObject({ level: 'stop' });
    const path = save('one.csv', spaced(100));
    const out = runCli(['check', path]).stdout;
    expect(out).toContain('In 8 rows a number or date could not be read');
    expect(out).toMatch(/row 100: weight “\d+ \. \d”: cannot be read, counted as missing/);
    expect(out).toContain('Missing values: weight 8 of 873 (0.9%)');
    const batch = runCli(['batch', dir]).stdout;
    expect(batch).toMatch(/one\.csv,ok,.*G19:8/);
    expect(batch).toMatch(/cm\.csv,blocked,.*G04:14\d/);
  });
  it('reads month names, and dates with a time, without guessing', () => {
    for (const [raw, iso] of [
      ['15-Jun-2023', '2023-06-15'],
      ['15 juin 2023', '2023-06-15'],
      ['1er août 2023', '2023-08-01'],
      ['3-févr.-23', '2023-02-03'],
      ['Jun 5, 2023', '2023-06-05'],
      ['5 jui 2023', null],
      ['31-Feb-2023', null],
      ['June 2023', null],
    ] as const)
      expect(toIsoDate(raw, null), raw).toBe(iso);
    expect(toIsoDate('04/05/2023 10:32', 'dmy')).toBe('2023-05-04');
    expect(toIsoDate('04/05/2023 10:32', 'mdy')).toBe('2023-04-05');
  });
  it('years or days written behind an age are not taken for months', () => {
    const { opened } = open('sex,age,weight,height\n1,2 ans,12,85\n1,24 mois,12,85\n2,30,12,88');
    expect(opened.children.map((c) => c.months)).toEqual([null, 24, 30]);
    expect(opened.cells).toEqual([{ row: 2, field: 'months', raw: '2 ans', problem: 'unreadable' }]);
  });
});

describe('column names', () => {
  it("recognises ENA for SMART's own columns", () => {
    const { mapping } = open(
      'SURVDATE,CLUSTER,TEAM,ID,HH,SEX,BIRTHDAT,MONTHS,WEIGHT,HEIGHT,EDEMA,MUAC\n2023-06-15,1,1,1,1,m,,16,9.3,75.0,n,146',
    );
    expect(mapping.columns).toEqual({
      measured: 0,
      cluster: 1,
      team: 2,
      child: 3,
      household: 4,
      sex: 5,
      born: 6,
      months: 7,
      kg: 8,
      cm: 9,
      oedema: 10,
      muac: 11,
    });
  });
  it("recognises WHO Anthro's columns", () => {
    const { mapping } = open(
      'CLUSTER,TEAM,ID,HH,SEX,DOV,DOB,WEIGHT,LENHEI,LORH,OEDEMA,ARMC\n1,1,1,1,1,2023-06-15,2021-06-01,11.3,85.0,H,N,146',
    );
    expect(mapping.columns).toMatchObject({
      measured: 5,
      born: 6,
      kg: 7,
      cm: 8,
      position: 9,
      oedema: 10,
      muac: 11,
    });
  });
  it('reads "N° Ménage", "N° Enfant" and a misspelt oedema column', () => {
    const { mapping, opened } = open(
      'Date enquête;Equipe;Grappe;N° Ménage;N° Enfant;Sexe;Date de naissance;Poids (kg);Taille (cm);Odèmes (O/N);PB (mm)\n22/12/2026;1;1;7;12;M;21/08/2025;8,8;75,9;O;136\n22/12/2026;1;1;8;13;F;21/08/2025;8,8;75,9;N;136',
    );
    expect(mapping.columns).toMatchObject({ household: 3, child: 4, oedema: 9, born: 6, measured: 0 });
    expect(opened.children[0]).toMatchObject({ household: '7', label: '12', oedema: true });
  });
  it('says so when no oedema column was read, and names a likely one', () => {
    const { opened } = open('sexe,age,poids,taille,OEDM bilat dem\n1,24,12,85,y\n2,24,12,86,n');
    expect(opened.guards.find((g) => g.id === 'G20')?.facts.near).toBe('OEDM bilat dem');
    const kabulNote = open(kabul(() => {})).opened.guards.some((g) => g.id === 'G20');
    expect(kabulNote).toBe(false);
  });
  it('accepts Fille among M and F, and never H and M as one sex', () => {
    expect(open('sex,age,weight,height\nM,24,12,85\nF,24,12,86\nFille,24,12,86').mapping.sexCodes).toEqual({
      m: 'boy',
      f: 'girl',
      fille: 'girl',
    });
    expect(open('sex,age,weight,height\nH,24,12,85\nM,24,12,86').mapping.sexCodes).toEqual({});
  });
});

describe('rows set aside are named', () => {
  const text = [
    'cluster,sex,date,date of birth,weight,height,muac,oedema',
    ...Array.from(
      { length: 80 },
      (_, i) =>
        `1,${1 + (i % 2)},2026-12-24,2024-0${1 + (i % 9)}-12,${11 + (i % 9) / 10},${84 + (i % 40) / 10},14${i % 10},n`,
    ),
    '1,1,2026-12-24,2027-01-05,11.2,85.1,140,n',
    '1,,2026-12-24,2024-05-05,11.2,85.1,140,n',
    '1,1,2026-12-24,2024-05-05,112,85.7,140,n',
  ].join('\n');
  it('with row, value and reason, on screen and in the CSV', () => {
    const { opened } = open(text);
    expect(opened.blocked).toBe(false);
    expect(setAside(opened, 'en')).toEqual([
      { row: 82, text: 'born after the survey date (“2027-01-05”), row left out' },
      { row: 83, text: 'no sex code we can read, row left out' },
      { row: 84, text: 'weight “112”: outside 0.5–60 kg, counted as missing' },
    ]);
    const csv = flaggedRowsToCsv(analyse(opened), 'fr');
    expect(csv).toMatch(/\n82;.*née? après|\n82;.*date de naissance après la date d’enquête/);
    expect(csv).toMatch(/\n84;.*poids « 112 » : hors de 0,5–60 kg/);
  });
});

describe('why a team is marked', () => {
  it('District G, team 10: too few 0 and 5 is not called rounding to 0 and 5', () => {
    const [header = '', ...rows] = readFileSync('data/examples/two-districts.csv', 'utf8')
      .trim()
      .split(/\r?\n/);
    const { opened } = open([header, ...rows.filter((r) => r.startsWith('District G,'))].join('\n'));
    const { scored } = analyse(opened);
    const team = scored.filter((c) => c.team === '10');
    const digits = lastDigits(
      team.map((c) => c.cm),
      'tenth',
    );
    if (!digits) throw new Error('no heights');
    expect(
      tonight(scored, 'team')
        .find((u) => u.unit === '10')
        ?.findings.find((f) => f.test === 'digitsHeight')?.level,
    ).toBe('first');
    expect([digits.endIn0or5, digits.n]).toEqual([23, 158]);
    const story = digitStory(digits);
    expect(story.roundsTo0or5).toBe(false);
    for (const d of story.often) expect(digits.counts[d]).toBeGreaterThan(digits.n / 10);
    const cli = runCli([
      'tonight',
      save('g.csv', [header, ...rows.filter((r) => r.startsWith('District G,'))].join('\n')),
    ]);
    expect(cli.stdout).toMatch(
      /team 10 +heights: last digits? .* too often \(23 of 158 end in 0 or 5, chance gives about 32\)/,
    );
  });
  it('a real pile-up on 0 and 5 still is', () => {
    expect(
      digitStory({ counts: [30, 5, 5, 5, 5, 28, 5, 5, 5, 5], n: 98, chi2: 0, p: 0, score: 0, endIn0or5: 58 }),
    ).toMatchObject({
      roundsTo0or5: true,
      often: [0, 5],
    });
  });
});

describe('one child on the command line', () => {
  const z = (...more: string[]) => runCli(['zscore', '--sex', 'boy', '--months', '24', ...more]);
  it('refuses measurements no child has', () => {
    for (const [flag, value] of [
      ['--cm', '850'],
      ['--kg', '90'],
      ['--muac', '11'],
    ] as const) {
      const res = z(flag, value);
      expect(res.code).toBe(64);
      expect(res.stderr).toContain(`${flag} ${value} is outside`);
    }
  });
  it('marks scores beyond the WHO limits', () => {
    expect(z('--cm', '110', '--kg', '9').stdout).toMatch(/haz: +\d+\.\d+ +beyond the WHO limits/);
  });
  it('gives the referral line at 114 mm, below -3 and with oedema, and never a diagnosis', () => {
    const refers = (...m: string[]) => /referral urgently/.test(z(...m).stdout);
    expect(refers('--cm', '85', '--kg', '12', '--muac', '114')).toBe(true);
    expect(refers('--cm', '85', '--kg', '12', '--muac', '115')).toBe(false);
    expect(refers('--cm', '85', '--kg', '9')).toBe(true);
    expect(refers('--cm', '85', '--kg', '12', '--oedema')).toBe(true);
    expect(z('--cm', '85', '--kg', '12').stdout).toContain('A score is not a diagnosis');
  });
  it('planner errors are sentences', () => {
    expect(runCli(['samplesize', '--rate', '12', '--margin', '12']).stderr).toBe(
      'This range would reach zero. Choose a smaller margin.\n',
    );
  });
});
