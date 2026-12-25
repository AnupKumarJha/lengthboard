// SPDX-License-Identifier: GPL-3.0-or-later
import { en } from './en.ts';
import { fr } from './fr.ts';

export type Lang = 'en' | 'fr';
export type Dict = typeof en;

/** French sets a space before : ; ? ! % and inside « ». It must not break, or a sign ends up alone on the next line. */
export const frenchSpaces = (text: string): string =>
  text.replace(/ (?=[:;?!%»])/g, '\u00a0').replace(/« /g, '«\u00a0');

function mapStrings<T>(value: T, change: (s: string) => string): T {
  if (typeof value === 'string') return change(value) as T;
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, change)])) as T;
}

export const dicts: Record<Lang, Dict> = { en, fr: mapStrings(fr, frenchSpaces) };

/** Fills `{name}`. `{name|row|rows}` prints the first word when `name` is 1 and the second otherwise. */
export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(
    /\{(\w+)(?:\|([^|}]*)\|([^}]*))?\}/g,
    (whole, k: string, one?: string, many?: string) => {
      if (!(k in vars)) return whole;
      if (one === undefined || many === undefined) return String(vars[k]);
      return String(vars[k]) === '1' ? one : many;
    },
  );
}

const LOCALE = { en: 'en-US', fr: 'fr-FR' } as const;

export function fmtNum(n: number, lang: Lang, digits = 1): string {
  return new Intl.NumberFormat(LOCALE[lang], {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n);
}

export function fmtInt(n: number, lang: Lang): string {
  return new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 0 }).format(Math.round(n));
}

/** A measurement with the decimals it was written with, and at least one: 71.0 stays 71.0 and 9.35 stays 9.35. */
export const fmtRead = (n: number, lang: Lang): string =>
  fmtNum(n, lang, Math.abs(n * 10 - Math.round(n * 10)) > 1e-6 ? 2 : 1);

/** `n` is already a percentage. */
export const fmtPct = (n: number, lang: Lang, digits = 1): string =>
  `${fmtNum(n, lang, digits)}${lang === 'fr' ? '\u00a0%' : '%'}`;

/** 24 Dec 2026, or 24/12/2026 in French. The day and month of an ISO date cannot be mistaken for each other in either. */
export function fmtDate(iso: string, lang: Lang): string {
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  if (lang === 'fr') return `${d}/${m}/${y}`;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${Number(d)} ${months[Number(m) - 1]} ${y}`;
}

export function loadLang(): Lang {
  try {
    const saved = localStorage.getItem('lengthboard.lang');
    if (saved === 'fr' || saved === 'en') return saved;
  } catch {
    // ignore storage errors
  }
  if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('fr')) return 'fr';
  return 'en';
}

export function saveLang(lang: Lang): void {
  try {
    localStorage.setItem('lengthboard.lang', lang);
  } catch {
    // ignore storage errors
  }
}
