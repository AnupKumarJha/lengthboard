// SPDX-License-Identifier: GPL-3.0-or-later
/** One sentence per guard, the same on the website, in the printed report and on the command line. */
import { cellFieldName, type GuardHit } from '../core/index.ts';
import { dicts, fmt, fmtNum, type Lang } from './index.ts';

type Key = keyof (typeof dicts)['en']['mapping']['guards'];

const BY_KIND: Record<string, Key> = {
  'G02 metres': 'G02metres',
  'G02 millimetres': 'G02mm',
  'G02 mixed': 'G02mixed',
  'G03 grams': 'G03grams',
  'G03 swapped': 'G03swapped',
  'G03 mixed': 'G03mixed',
  'G04 mixed': 'G04mixed',
  'G06 years': 'G06years',
  'G06 days': 'G06days',
  'G07 mixed-formats': 'G07mixed',
  'G07 ambiguous': 'G07ambig',
  'G07 serials': 'G07serial',
  'G07 age-mismatch': 'G07gap',
  'G07 single-age-gaps': 'G07single',
  'G01 oedema-code': 'G01oedema',
  'G01 no-eligible': 'G01nobody',
  'G15 incomplete-design': 'G15gaps',
  'G18 too-many-rows': 'G18rows',
  'G18 bad-weighting': 'G18weight',
};

function keyOf(g: GuardHit): Key {
  const named = BY_KIND[`${g.id} ${g.facts.kind ?? g.facts.reason ?? ''}`];
  if (named) return named;
  if (g.id === 'G04' && g.level === 'note') return 'G04note';
  if (g.id === 'G05a') return Number(g.facts.codes) > 2 ? 'G05many' : g.facts.codes === 1 ? 'G05one' : 'G05a';
  if ((g.id === 'G14' || g.id === 'G19') && g.level === 'stop') return `${g.id}stop` as Key;
  if (g.id === 'G20' && g.facts.near !== undefined) return 'G20near';
  return g.id as Key;
}

export function guardText(g: GuardHit, lang: Lang): string {
  const facts: Record<string, string | number> = { ...g.facts, count: g.count };
  for (const k of ['median', 'medianKg', 'medianCm', 'medianMonths', 'percent']) {
    const v = g.facts[k];
    if (typeof v === 'number') facts[k] = fmtNum(v, lang, Number.isInteger(v) ? 0 : 1);
  }
  if (typeof g.facts.field === 'string' && g.facts.field)
    facts.field = cellFieldName(g.facts.field as Parameters<typeof cellFieldName>[0], lang);
  return fmt(dicts[lang].mapping.guards[keyOf(g)], facts);
}
