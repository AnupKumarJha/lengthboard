// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { en } from '../src/web/i18n/en.ts';
import { fr } from '../src/web/i18n/fr.ts';
import { fmtNum } from '../src/web/i18n/index.ts';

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
});
