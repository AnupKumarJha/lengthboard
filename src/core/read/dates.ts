// SPDX-License-Identifier: GPL-3.0-or-later
/** Dates as people type them: ISO, day or month first, Excel day numbers, and month names in English, French and Spanish. */
import { normalizeDigits, normalizeText } from './words.ts';
import { serialToDate } from './xlsx.ts';

/** 3/4/2026, also with a time behind it. */
const TWO_NUMBERS = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[ T]+\d{1,2}:\d{2}.*)?$/;

const MONTHS: readonly (readonly string[])[] = [
  ['january', 'janvier', 'enero'],
  ['february', 'fevrier', 'febrero'],
  ['march', 'mars', 'marzo'],
  ['april', 'avril', 'abril'],
  ['may', 'mai', 'mayo'],
  ['june', 'juin', 'junio'],
  ['july', 'juillet', 'julio'],
  ['august', 'aout', 'agosto'],
  ['september', 'septembre', 'septiembre'],
  ['october', 'octobre', 'octubre'],
  ['november', 'novembre', 'noviembre'],
  ['december', 'decembre', 'diciembre'],
];

/** 1 to 12, or 0 when the word is no month or could be two of them ("jui"). */
function monthOf(word: string): number {
  if (word.length < 3) return 0;
  const hits = MONTHS.flatMap((names, i) => (names.some((name) => name.startsWith(word)) ? [i + 1] : []));
  return hits.length === 1 ? (hits[0] as number) : 0;
}

const fullYear = (y: number): number => (y < 100 ? y + (y >= 50 ? 1900 : 2000) : y);

/** "15-Jun-2023", "15 juin 2023" or "Jun 15, 2023". The month is written out, so nothing has to be guessed. */
function namedDate(raw: string): string | null {
  const s = normalizeText(raw);
  const dayFirst = /^(\d{1,2}) ?(?:er |de )?([a-z]+) ?(?:de )?(\d{4}|\d{2})$/.exec(s);
  const monthFirst = dayFirst ? null : /^([a-z]+) (\d{1,2}) (\d{4}|\d{2})$/.exec(s);
  const [day, word, year] = dayFirst
    ? [dayFirst[1], dayFirst[2], dayFirst[3]]
    : monthFirst
      ? [monthFirst[2], monthFirst[1], monthFirst[3]]
      : [];
  if (!day || !word || !year) return null;
  const month = monthOf(word);
  return month ? formatDate(fullYear(Number(year)), month, Number(day)) : null;
}

export interface DateAnalysis {
  order: 'ymd' | 'dmy' | 'mdy' | 'serial' | null;
  mixedRows: number[];
  serialRows: number[];
  ambiguousSample: string | null;
  ambiguousRows: number[];
}

export function inspectDateColumn(
  rows: readonly string[][],
  startRow: number,
  firstRow: number,
  col: number,
): DateAnalysis {
  let isoCount = 0;
  let aOver12 = 0;
  let bOver12 = 0;
  const dmyRows: number[] = [];
  const mdyRows: number[] = [];
  const serialRows: number[] = [];
  const ambiguousRows: number[] = [];
  let ambiguousSample: string | null = null;

  for (let i = startRow; i < rows.length; i++) {
    const raw = normalizeDigits(rows[i]?.[col] ?? '').trim();
    if (!raw) continue;
    const excelRow = firstRow + i;
    if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/.test(raw)) {
      isoCount++;
      continue;
    }
    if (namedDate(raw)) {
      isoCount++;
      continue;
    }
    if (/^\d{5}(\.\d+)?$/.test(raw)) {
      const n = Number(raw);
      if (n >= 30_000 && n <= 60_000) {
        serialRows.push(excelRow);
        continue;
      }
    }
    const m = TWO_NUMBERS.exec(raw);
    if (m) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      if (a > 12 && b <= 12) {
        aOver12++;
        dmyRows.push(excelRow);
      } else if (b > 12 && a <= 12) {
        bOver12++;
        mdyRows.push(excelRow);
      } else if (a <= 12 && b <= 12) {
        ambiguousRows.push(excelRow);
        if (!ambiguousSample) ambiguousSample = raw;
      }
    }
  }

  if (serialRows.length > 0) {
    return { order: null, mixedRows: [], serialRows, ambiguousSample: null, ambiguousRows: [] };
  }
  if (aOver12 > 0 && bOver12 > 0) {
    return {
      order: null,
      mixedRows: [...dmyRows, ...mdyRows].sort((x, y) => x - y),
      serialRows: [],
      ambiguousSample: null,
      ambiguousRows: [],
    };
  }
  if (aOver12 > 0)
    return { order: 'dmy', mixedRows: [], serialRows: [], ambiguousSample: null, ambiguousRows: [] };
  if (bOver12 > 0)
    return { order: 'mdy', mixedRows: [], serialRows: [], ambiguousSample: null, ambiguousRows: [] };
  if (ambiguousRows.length > 0) {
    return { order: null, mixedRows: [], serialRows: [], ambiguousSample, ambiguousRows };
  }
  return {
    order: isoCount > 0 ? 'ymd' : null,
    mixedRows: [],
    serialRows: [],
    ambiguousSample: null,
    ambiguousRows: [],
  };
}

export function toIsoDate(raw: string, order: 'ymd' | 'dmy' | 'mdy' | 'serial' | null): string | null {
  const s = normalizeDigits(raw).trim();
  if (!s) return null;
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (iso) return formatDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const named = namedDate(s);
  if (named) return named;
  if (order === 'serial' && /^\d{5}(\.\d+)?$/.test(s)) return serialToDate(Number(s));
  const m = TWO_NUMBERS.exec(s);
  if (!m) return null;
  const y = fullYear(Number(m[3]));
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (order === 'mdy') return formatDate(y, a, b);
  if (order === 'dmy') return formatDate(y, b, a);
  return null;
}

function formatDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function daysBetween(bornIso: string, measuredIso: string): number | null {
  const a = Date.parse(`${bornIso}T00:00:00Z`);
  const b = Date.parse(`${measuredIso}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86_400_000);
}
