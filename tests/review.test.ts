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
