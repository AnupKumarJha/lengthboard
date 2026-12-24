// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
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
    expect(() => readText('sex,age,height\n' + '1,2,3\n'.repeat(60001))).toThrow(/too-large/);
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
