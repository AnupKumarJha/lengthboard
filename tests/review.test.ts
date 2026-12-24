// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { runCli } from '../src/cli/main.ts';
import {
  analyse,
  childrenToCsv,
  flaggedRowsToCsv,
  guessMapping,
  openSheet,
  readText,
} from '../src/core/index.ts';

function open(text: string) {
  const sheet = readText(text);
  return openSheet(sheet, guessMapping(sheet));
}
describe('review regressions', () => {
  it('rejects malformed options before computing a plausible result', () => {
    for (const args of [
      ['samplesize', '--rate', '12', '--margin', '3', '--deff', 'x'],
      ['samplesize', '--rate', '12', '--margin', '3', '--defff', '2'],
      ['tonight', 'data/examples/kabul.csv', '--until', '2024-02-30'],
      ['zscore', '--sex', 'boy', '--position', 'up'],
      ['check', 'data/examples/kabul.csv', '--ages', '0-68'],
    ])
      expect(runCli(args).code).toBe(64);
  });
  it('requires confirmation before using a row of unfamiliar column names', () => {
    const s = readText('X1,X2,X3,X4\n1,19,10,80');
    const m = guessMapping(s);
    m.columns = { sex: 0, months: 1, kg: 2, cm: 3 };
    m.sexCodes = { '1': 'boy' };
    expect(openSheet(s, m).blocked).toBe(true);
    expect(openSheet(s, { ...m, headerRow: 0, dataStartRow: 1 }).children.map((c) => c.row)).toEqual([2]);
  });

  it('allows an ambiguous single sex code to be confirmed as a girl', () => {
    const sheet = readText('sex,age,weight,height\ng,24,11,83');
    const m = guessMapping(sheet);
    const guard = openSheet(sheet, m).guards.find((g) => g.id === 'G05a');
    if (!guard?.repair) throw new Error('missing confirmation');
    expect(openSheet(sheet, applyRepair(m, guard.repair, '')).children[0]?.sex).toBe('girl');
  });
  it('keeps negative scores numeric and protects spreadsheet text', () => {
    const s = analyse(open('team,cluster,sex,age,weight,height\n=1+2,"a,b",1,40,3,80'));
    for (const csv of [childrenToCsv(s), flaggedRowsToCsv(s)]) {
      expect(csv).toContain('"a,b",\'=1+2');
      expect(csv).toMatch(/,-\d+\.\d\d/);
      expect(csv).not.toContain(",'-");
    }
  });
});

import { strToU8, zipSync } from 'fflate';
import { applyRepair, ReadError, readFile } from '../src/core/index.ts';

describe('sheet boundaries', () => {
  it('refuses truncated quoted rows, oversized grids and malformed Excel coordinates', () => {
    expect(() => readText('sex,age,weight,height\n1,12,"9,76\n2,19,10,79')).toThrow(ReadError);
    expect(() => readText(`sex,age,height\n${'1,2,3\n'.repeat(60001)}`)).toThrow(/too-large/);
    for (const row of ['1.1', '1048576']) {
      const bytes = zipSync({
        'xl/workbook.xml': strToU8('<sheet name="A"/>'),
        'xl/worksheets/sheet1.xml': strToU8(`<worksheet><row r="${row}"><c><v>5</v></c></row></worksheet>`),
      });
      expect(() => readFile(bytes)).toThrow(ReadError);
    }
  });
  it('recognises French ligatures, swelling signs and different date layouts', () => {
    const s = open(
      'Sexe;Poids;Taille;Date de naissance;Date;Œdèmes\nF;10;80;24/03/2024;2026-03-24;oui\nG;11;85;25/03/2024;2026-03-25;++',
    );
    expect(s.children.map((c) => c.ageDays)).toEqual([730, 730]);
    expect(analyse(s).urgentRows).toEqual([2, 3]);
  });
  it('applies two unit repairs only to the intended rows', () => {
    const s = readText('sex,age,weight,height\n1,20,10000,0.78\n2,22,11000,0.82\n1,25,12000,86');
    let m = guessMapping(s);
    for (const g of openSheet(s, m).guards) if (g.repair?.kind === 'scale') m = applyRepair(m, g.repair);
    expect(openSheet(s, m).children.map((c) => [c.kg, c.cm])).toEqual([
      [10, 78],
      [11, 82],
      [12, 86],
    ]);
  });
  it('does not report a header, a missing sampling weight or unknown age without height as eligible', () => {
    expect(open('sex,age,weight,height').blocked).toBe(true);
    expect(open('sex,age,muac\n1,,110').blocked).toBe(true);
    const s = readText('sex,age,muac,sw\n1,12,134,\n2,12,139,3');
    const m = guessMapping(s);
    m.columns.weighting = 3;
    expect(openSheet(s, m).blocked).toBe(true);
  });
});

import { findRate, households, PlanError, sampleForRate, tonight } from '../src/core/index.ts';

it('refuses impossible household targets and nonfinite plan inputs', () => {
  for (const children of [-10, 0, 1.5])
    expect(() => households({ children, householdSize: 5, shareUnderFive: 18 })).toThrow(PlanError);
  expect(() => sampleForRate({ rate: 12, margin: 3, deff: Infinity })).toThrow(PlanError);
});
describe('rate interpretation', () => {
  it('reports identical scores as zero spread and flags a team with identical readings', () => {
    const survey = analyse(
      open(
        `team,sex,age,weight,height\n${Array.from({ length: 20 }, (_, i) => `A,1,${24 + i},11,85`).join('\n')}`,
      ),
    );
    expect(survey.checks.results.find((c) => c.key === 'spread')?.value).toBe(0);
    expect(tonight(survey.scored, 'team')[0]?.findings.find((f) => f.test === 'alike')?.level).toBe('first');
  });

  it('does not use the 6–59 month arm threshold on younger infants or publish small sensitivity rates', () => {
    const sheet = readText('sex,age,weight,height,muac\n1,4,6,62,110\n2,24,11,80,114\n1,25,12,85,125');
    const s = analyse(openSheet(sheet, guessMapping(sheet), { ages: [0, 60] }));
    expect(s.urgentRows).toEqual([3]);
    expect(findRate(s.rates, 'wastingArm', 'all', 'none')).toMatchObject({ n: 2, cases: 1 });
    expect(s.sensitivity.every((r) => r.wasting === null)).toBe(true);
  });
  it('cannot estimate weight-based prevalence from arm readings and oedema alone', () => {
    const survey = analyse(open('sex,age,muac,oedema\n1,24,129,y\n2,23,134,n'));
    expect(survey.urgentRows).toEqual([2]);
    for (const k of ['wasting', 'underweight'] as const)
      expect(findRate(survey.rates, k, 'all', 'fixed')).toBeNull();
  });
  it('keeps oedema in severe counts without inventing an arm survey', () => {
    const s = analyse(open('sex,age,weight,height,oedema\n1,24,12,80,y\n2,24,13,82,n'));
    expect(findRate(s.rates, 'wastingArm', 'all', 'none')).toBeNull();
    expect(findRate(s.rates, 'wasting', 'severe', 'survey')?.cases).toEqual(1);
  });
  it('keeps identically numbered clusters separate and stops on partially mapped design data', () => {
    const s = analyse(open('stratum,cluster,sex,age,weight,height\nN,1,1,24,11,86\nS,1,2,25,12,83'));
    expect(s.clusters).toHaveLength(2);
    expect(open('cluster,sex,age,weight,height\n1,1,24,11,86\n,2,25,12,83').blocked).toBe(true);
  });
  it('refuses to invent a design effect or interval for a single-cluster survey', () => {
    const rows = ['cluster,sex,age,weight,height'];
    for (let i = 0; i < 40; i++) {
      const kg = i < 4 ? 7.6 + i * 0.1 : 10.2 + i * 0.13;
      const cm = 76.0 + i * 0.7;
      rows.push(`1,${i % 2 === 0 ? 1 : 2},${14 + i},${kg.toFixed(1)},${cm.toFixed(1)}`);
    }
    const s = analyse(open(rows.join('\n')));
    const est = findRate(s.rates, 'wasting', 'all', 'survey');
    expect(est).not.toBeNull();
    expect(est?.df).toBe(0);
    expect(est?.interval).toBeNull();
    expect(est?.linear).toBeNull();
    expect(est?.deff).toBeNull();
    expect(s.checks.results.find((c) => c.key === 'clumping')?.notRun).toBe('no-clusters');
  });
});
