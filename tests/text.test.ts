// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { en } from '../src/i18n/en.ts';
import { fr } from '../src/i18n/fr.ts';
import { dicts, fmt, fmtDate, fmtNum, fmtPct, fmtRead } from '../src/i18n/index.ts';
import { groups } from '../src/proof/checks.ts';
import { readNumber } from '../src/web/components/NumberField.tsx';
import { GROUPS_FR, setRows, THIN } from '../src/web/proof-text.ts';

function flattenStrings(obj: unknown, prefix = ''): [string, string][] {
  if (typeof obj === 'string') return [[prefix, obj]];
  if (!obj || typeof obj !== 'object') return [];
  return Object.entries(obj).flatMap(([k, v]) => flattenStrings(v, prefix ? `${prefix}.${k}` : k));
}

describe('copy and translation invariants', () => {
  it('every English key exists in French and vice versa', () => {
    const enKeys = flattenStrings(en)
      .map(([k]) => k)
      .sort();
    const frKeys = flattenStrings(fr)
      .map(([k]) => k)
      .sort();
    expect(frKeys).toEqual(enKeys);
  });

  it('no tool copy uses the whole words valid, invalid, reject, pass, or fail', () => {
    const banned = /\b(valid|invalid|reject|pass|fail)\b/i;
    for (const [lang, dict] of [
      ['en', en],
      ['fr', fr],
    ] as const) {
      for (const [key, val] of flattenStrings(dict)) {
        expect(banned.test(val), `${lang}.${key} contains forbidden wording: "${val}"`).toBe(false);
      }
    }
  });

  it('French numbers use decimal commas and French footer carries the machine-translation note', () => {
    expect(fmtNum(3.6, 'fr', 1)).toBe('3,6');
    expect(fmtNum(3.6, 'en', 1)).toBe('3.6');
    expect(fr.footer.translationNote).toContain('Traduction automatique');
  });

  it('one is singular in both languages', () => {
    const say = (lang: 'en' | 'fr', n: number) => fmt(dicts[lang].mapping.guards.G11, { count: n });
    expect(say('en', 1)).toBe('1 blank row was skipped.');
    expect(say('en', 2)).toBe('2 blank rows were skipped.');
    expect(say('fr', 1)).toBe('1 ligne vide ignorée.');
    expect(fmt(dicts.fr.mapping.repairs.scaleCmMixed, { n: 1 })).toBe('Multiplier 1 taille par 100');
  });

  it('every placeholder is spelled the same in both languages', () => {
    const names = (text: string) => [...new Set([...text.matchAll(/\{(\w+)/g)].map((m) => m[1]))].sort();
    const french = new Map(flattenStrings(fr));
    // The French summary of the total leaves the word order to its own sentence but needs the same facts.
    for (const [key, text] of flattenStrings(en))
      expect(names(french.get(key) ?? ''), key).toEqual(names(text));
  });

  it('French signs: a hard space before : ; ? % and a day-first date', () => {
    expect(fmtPct(16.7, 'fr')).toBe('16,7\u00a0%');
    expect(fmtPct(16.7, 'en')).toBe('16.7%');
    expect(fmtDate('2026-12-24', 'fr')).toBe('24/12/2026');
    expect(fmtDate('2026-12-24', 'en')).toBe('24 Dec 2026');
    expect(fmtRead(71, 'fr')).toBe('71,0');
    expect(fmtRead(9.35, 'en')).toBe('9.35');
    for (const [key, text] of flattenStrings(dicts.fr)) expect(/ [:;?!%»]/.test(text), key).toBe(false);
  });

  it('number boxes read a comma as a decimal sign and never drop it', () => {
    expect(['1,6', '1.6', ' 2 000 ', '1\u00a0200,5', ',5', '3,'].map(readNumber)).toEqual([
      1.6, 1.6, 2000, 1200.5, 0.5, 3,
    ]);
    for (const bad of ['', '1,6,2', '-3', 'abc', '1e9']) expect(readNumber(bad), bad).toBeNaN();
  });

  it('the French Proof page has a title and a summary for every group', () => {
    expect(Object.keys(GROUPS_FR).sort()).toEqual(groups.map((g) => g.id).sort());
    expect(setRows('fr').map((r) => r.id)).toEqual(setRows('en').map((r) => r.id));
    expect(THIN.fr).toHaveLength(THIN.en.length);
  });
});
