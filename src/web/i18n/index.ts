// SPDX-License-Identifier: GPL-3.0-or-later
import { en } from './en.ts';
import { fr } from './fr.ts';

export type Lang = 'en' | 'fr';
export type Dict = typeof en;

export const dicts: Record<Lang, Dict> = { en, fr };

export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`));
}

export function fmtNum(n: number, lang: Lang, digits = 1): string {
  return new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n);
}

export function fmtInt(n: number, lang: Lang): string {
  return new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-US', {
    maximumFractionDigits: 0,
  }).format(Math.round(n));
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
