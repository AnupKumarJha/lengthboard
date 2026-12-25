// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Column mapping, header detection, unit and coding guards (G01-G20), and turning a raw sheet into Children.
 * Any guard with level 'stop' sets `opened.blocked = true` so no result can appear until the doubt is settled.
 */
import { type CompletenessField, type Missing, missingPercent } from '../checks.ts';
import { beyond, fixedLimits } from '../limits.ts';
import { moments } from '../stats.ts';
import type { Child, Position, Sex } from '../types.ts';
import { ageInDays, DAYS_PER_MONTH, scoreChild } from '../zscore.ts';
import { type CellNote, outsidePlain } from './cells.ts';
import { daysBetween, inspectDateColumn, toIsoDate } from './dates.ts';
import { isBlankRow, type Sheet } from './sheet.ts';
import { normalizeDigits, normalizeText } from './words.ts';

export type Field =
  | 'cluster'
  | 'team'
  | 'measured'
  | 'household'
  | 'child'
  | 'sex'
  | 'born'
  | 'months'
  | 'kg'
  | 'cm'
  | 'position'
  | 'muac'
  | 'oedema'
  | 'weighting'
  | 'stratum';

export const ALL_FIELDS: readonly Field[] = [
  'cluster',
  'team',
  'measured',
  'household',
  'child',
  'sex',
  'born',
  'months',
  'kg',
  'cm',
  'position',
  'muac',
  'oedema',
  'weighting',
  'stratum',
];

/** Doubts a person may settle by saying "it is right as it is", or "count those values as missing". */
export type GuardConfirmable = 'G02' | 'G03' | 'G04' | 'G05b' | 'G13' | 'G14' | 'G17' | 'G19';

export interface Mapping {
  columns: Partial<Record<Field, number>>;
  /** 0-based index of the header row in sheet.rows, or -1 if none was found. */
  headerRow: number;
  /** 0-based index of the first data row in sheet.rows. */
  dataStartRow: number;
  /** Column titles for display (joined when a merged group header sits above). */
  headers: string[];
  headerNotes: ('title' | 'units' | 'joined')[];
  /** Sampling weight column proposed by name, kept unticked until the user chooses it. */
  proposedWeighting: number | null;
  sexCodes: Record<string, Sex>;
  dateOrder: 'dmy' | 'mdy' | 'ymd' | 'serial' | null;
  commaMode: 'decimal' | 'thousands' | null;
  scale: Partial<Record<'kg' | 'cm' | 'muac' | 'months', number>>;
  /** When a column mixes two units (G02, G03, G04): the 1-based Excel rows the scale applies to. Otherwise all rows. */
  scaleRows?: Partial<Record<'kg' | 'cm' | 'muac', number[]>>;
  /** True when ages were converted from whole years, so height- and weight-for-age stay off. */
  coarseAges?: boolean;
  /** 1-based Excel row numbers left out by the user (for example, duplicate rows). */
  leaveOutRows: number[];
  confirmed: GuardConfirmable[];
}

export type Repair =
  | { kind: 'scale'; field: 'kg' | 'cm' | 'muac' | 'months'; by: number; rows?: number[] }
  | { kind: 'swap'; a: Field; b: Field }
  | { kind: 'swapSex' }
  | { kind: 'sexBoy'; codes: string[] }
  | { kind: 'dateOrder'; choices: ('dmy' | 'mdy' | 'serial')[] }
  | { kind: 'commaMode' }
  | { kind: 'muacUnit' }
  | { kind: 'leaveOut'; rows: number[] }
  | { kind: 'choose'; field: Field }
  | { kind: 'confirm'; id: GuardConfirmable };

export interface GuardHit {
  id: string;
  level: 'stop' | 'note';
  rows: number[];
  count: number;
  repair: Repair | null;
  facts: Record<string, string | number>;
}

export type ExclusionReason =
  | 'blank'
  | 'no-sex'
  | 'born-after-visit'
  | 'age-below'
  | 'age-above'
  | 'age-unknown-height-outside'
  | 'left-out-by-user'
  | 'no-measurement';

export interface Opened {
  children: Child[];
  guards: GuardHit[];
  blocked: boolean;
  /** `value`: what the cell said, when that explains the reason. */
  excluded: { row: number; reason: ExclusionReason; value?: string }[];
  /** Every cell that was typed in and now counts as missing. */
  cells: CellNote[];
  rowsRead: number;
  missing: Missing[];
  headers: string[];
}

/** Exact and prefix names in English, French and Spanish, normalized without accents or punctuation. */
const ALIASES: Record<Field, readonly string[]> = {
  cluster: ['cluster', 'clust', 'psu', 'ea', 'grappe', 'grap', 'zd', 'conglomerado'],
  team: ['team', 'equipe', 'eq', 'enumerator', 'enqueteur', 'measurer', 'mesureur', 'equipo'],
  // 'survdate' is the column ENA for SMART writes itself; 'dov' is the one WHO Anthro uses.
  measured: [
    'date',
    'survdate',
    'surv date',
    'survey date',
    'dos',
    'date of survey',
    'dov',
    'date of visit',
    'visit date',
    'date of measurement',
    'measurement date',
    'interview date',
    'date enquete',
    'date de l enquete',
    'date de visite',
    'date visite',
    'date de mesure',
    'date de la mesure',
    'date mesure',
    'date de collecte',
    'fecha',
  ],
  household: ['hh', 'hhid', 'household', 'id household', 'menage', 'id menage', 'hogar'],
  child: ['id', 'child', 'child id', 'enfant', 'id enfant', 'nino'],
  sex: ['sex', 'sexe', 'gender', 'genre', 'sexo'],
  born: [
    'dob',
    'birth',
    'birthdate',
    'date of birth',
    'birthdat',
    'ddn',
    'date naiss',
    'date naissance',
    'date de naissance',
    'fecha de nacimiento',
  ],
  months: ['age', 'agemons', 'age months', 'age mois', 'months', 'mois', 'edad'],
  kg: ['weight', 'wt', 'poids', 'peso', 'wgt'],
  cm: ['height', 'ht', 'length', 'lenhei', 'taille', 'talla', 'hgt'],
  position: ['measure', 'position', 'lying', 'standing', 'couche debout', 'lorh'],
  muac: ['muac', 'pb', 'perimetre brachial', 'armc', 'arm circumference'],
  oedema: ['oedema', 'edema', 'oedeme', 'oedemes', 'odeme', 'odemes', 'edeme', 'edemes', 'swelling'],
  weighting: ['sw', 'wt factor', 'wtfactor', 'sampling weight', 'poids sondage', 'ponderation'],
  stratum: ['strata', 'stratum', 'strate', 'region'],
};

const UNIT_WORDS = new Set([
  'kg',
  'g',
  'gr',
  'cm',
  'm',
  'mm',
  'mois',
  'months',
  'month',
  'mth',
  'ans',
  'years',
  'year',
  'jours',
  'days',
  'day',
  'y',
  'n',
  'm/f',
  '1/2',
  'yyyy-mm-dd',
  'dd/mm/yyyy',
  'mm/dd/yyyy',
]);

const MAX_ROWS = 50_000;

/** Above this share of a column (and at least so many cells), values that drop out stop the analysis. Our choice. */
const MOST_LOST_SHARE = 0.05;
const FEWEST_LOST_CELLS = 3;

function matchHeader(raw: string): { field: Field; exact: boolean; length: number } | null {
  // "N° Ménage", "No. enfant" and "Num grappe" name the thing behind the number sign.
  const norm = normalizeText(raw).replace(/^(?:n|no|nr|num|numero|number) (?=.)/, '');
  if (!norm) return null;
  let best: { field: Field; exact: boolean; length: number } | null = null;
  for (const field of ALL_FIELDS) {
    for (const alias of ALIASES[field]) {
      const exact = norm === alias;
      const prefix =
        !exact && (norm.startsWith(`${alias} `) || (alias.length >= 3 && norm.startsWith(alias)));
      if (!exact && !prefix) continue;
      if (!best || (exact && !best.exact) || (exact === best.exact && alias.length > best.length)) {
        best = { field, exact, length: alias.length };
      }
    }
  }
  return best;
}

function isUnitsRow(row: readonly string[]): boolean {
  const filled = row.map((c) => c.trim()).filter(Boolean);
  if (filled.length === 0) return false;
  let units = 0;
  for (const cell of filled) {
    const bare = cell
      .replace(/[()[\]]/g, '')
      .trim()
      .toLowerCase();
    // A real data number (not 1/2) means this is data, not a units row.
    if (/^-?\d+([.,]\d+)?$/.test(normalizeDigits(bare))) return false;
    if (UNIT_WORDS.has(bare)) units++;
  }
  return units >= 2 || (units >= 1 && units === filled.length);
}

/** Finds the header row among the first 15 non-empty rows and guesses column assignments. */
export function guessMapping(sheet: Sheet): Mapping {
  const nonEmpty: number[] = [];
  for (let i = 0; i < sheet.rows.length && nonEmpty.length < 15; i++) {
    if (!isBlankRow(sheet.rows[i] as string[])) nonEmpty.push(i);
  }

  let bestRow = -1;
  let bestScore = 0;
  let bestCount = 0;
  for (const r of nonEmpty) {
    const row = sheet.rows[r] as string[];
    const fields = new Set<Field>();
    let score = 0;
    for (const cell of row) {
      const hit = matchHeader(cell);
      if (hit) {
        fields.add(hit.field);
        score += hit.exact ? 3 : 1;
      }
    }
    if (fields.size >= 3 && (fields.size > bestCount || (fields.size === bestCount && score > bestScore))) {
      bestRow = r;
      bestCount = fields.size;
      bestScore = score;
    }
  }

  const headerNotes: Mapping['headerNotes'] = [];
  if (bestRow < 0) {
    const headers = (sheet.rows[0] ?? []).map((c, i) => c.trim() || `Column ${i + 1}`);
    return {
      columns: {},
      headerRow: -1,
      dataStartRow: 0,
      headers,
      headerNotes,
      proposedWeighting: null,
      sexCodes: {},
      dateOrder: null,
      commaMode: null,
      scale: {},
      leaveOutRows: [],
      confirmed: [],
    };
  }

  const rawHeader = sheet.rows[bestRow] as string[];
  const width = Math.max(rawHeader.length, ...sheet.rows.slice(bestRow, bestRow + 10).map((r) => r.length));
  let headers = Array.from({ length: width }, (_, i) => (rawHeader[i] ?? '').trim());

  // Check for a merged group header row directly above the header row.
  const above = bestRow > 0 ? sheet.rows[bestRow - 1] : undefined;
  const aboveNonEmpty = above ? above.filter((c) => c.trim() !== '').length : 0;
  const headerNonEmpty = rawHeader.filter((c) => c.trim() !== '').length;
  const aboveDistinct = above ? new Set(above.map((c) => c.trim()).filter(Boolean)).size : 0;
  if (
    above &&
    aboveNonEmpty > 0 &&
    (sheet.merged || aboveNonEmpty < headerNonEmpty) &&
    aboveDistinct < headerNonEmpty &&
    aboveDistinct >= 1 &&
    bestRow >= 1
  ) {
    // Only join if at least one upper cell differs from the cell below and looks like a group label.
    const joined = headers.map((h, i) => {
      const top = (above[i] ?? '').trim();
      if (!top || top.toLowerCase() === h.toLowerCase()) return h;
      if (!h) return top;
      return `${top} ${h}`;
    });
    // If joining matches at least as many known fields or the sheet had merged headers, keep it.
    if (sheet.merged && aboveDistinct >= 2) {
      headers = joined;
      headerNotes.push('joined');
    } else if (bestRow > 0) {
      headerNotes.push('title');
    }
  } else if (bestRow > 0 && sheet.rows.slice(0, bestRow).some((r) => !isBlankRow(r))) {
    headerNotes.push('title');
  }

  let dataStartRow = bestRow + 1;
  const scale: Mapping['scale'] = {};
  if (dataStartRow < sheet.rows.length && isUnitsRow(sheet.rows[dataStartRow] as string[])) {
    const unitRow = sheet.rows[dataStartRow] as string[];
    headerNotes.push('units');
    dataStartRow++;
    // Keep unit hints only as non-destructive metadata; guards still confirm unusual units if needed.
    void unitRow;
  }

  // Assign columns: exact matches first, longest alias wins; 'wt' is body weight unless kg already found.
  const candidates: { col: number; field: Field; exact: boolean; length: number; norm: string }[] = [];
  headers.forEach((h, col) => {
    const norm = normalizeText(h);
    const hit = matchHeader(h);
    if (hit) candidates.push({ col, field: hit.field, exact: hit.exact, length: hit.length, norm });
  });
  candidates.sort((a, b) => {
    if (a.exact !== b.exact) return a.exact ? -1 : 1;
    if (a.length !== b.length) return b.length - a.length;
    return a.col - b.col;
  });

  const columns: Partial<Record<Field, number>> = {};
  const usedCols = new Set<number>();
  let proposedWeighting: number | null = null;
  for (const c of candidates) {
    if (usedCols.has(c.col)) continue;
    if (c.field === 'weighting') {
      if (proposedWeighting === null) proposedWeighting = c.col;
      continue;
    }
    if (c.field === 'kg' && c.norm === 'wt' && columns.kg !== undefined) {
      if (proposedWeighting === null) proposedWeighting = c.col;
      continue;
    }
    if (columns[c.field] === undefined) {
      columns[c.field] = c.col;
      usedCols.add(c.col);
    }
  }

  const sexCodes = detectSexCodes(sheet, dataStartRow, columns.sex);

  return {
    columns,
    headerRow: bestRow,
    dataStartRow,
    headers: headers.map((h, i) => h || `Column ${i + 1}`),
    headerNotes,
    proposedWeighting,
    sexCodes,
    dateOrder: null,
    commaMode: null,
    scale,
    leaveOutRows: [],
    confirmed: [],
  };
}

/** Normalizes a sex code cell: trims, strips accents, collapses "1.0" to "1" and "2.0" to "2". */
function cleanCode(raw: string): string {
  if (/^\+{1,3}$/.test(raw.trim())) return '+';
  const s = normalizeText(normalizeDigits(raw));
  if (/^\d+ 0+$/.test(s)) return s.split(' ')[0] as string;
  return s;
}

const KNOWN_SEX_PAIRS: readonly [string, string][] = [
  ['1', '2'],
  ['m', 'f'],
  ['male', 'female'],
  ['masculin', 'feminin'],
  ['garcon', 'fille'],
  ['h', 'f'],
  ['homme', 'femme'],
  ['b', 'g'],
  ['boy', 'girl'],
  ['g', 'f'],
];

/** Whole words mean the same whatever else is in the column, so "Fille" may stand among M and F. */
const SEX_WORDS: Record<string, Sex> = Object.assign(Object.create(null) as Record<string, Sex>, {
  male: 'boy',
  masculin: 'boy',
  garcon: 'boy',
  homme: 'boy',
  boy: 'boy',
  female: 'girl',
  feminin: 'girl',
  fille: 'girl',
  femme: 'girl',
  girl: 'girl',
});

export function detectSexCodes(sheet: Sheet, startRow: number, col: number | undefined): Record<string, Sex> {
  if (col === undefined) return {};
  const counts = new Map<string, number>();
  for (let i = startRow; i < sheet.rows.length; i++) {
    const v = cleanCode(sheet.rows[i]?.[col] ?? '');
    if (!v) continue;
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  const codes = [...counts.keys()];
  if (codes.length === 0) return {};
  // Check known pairs (works even when a survey has only one sex present, except bare 'g' or '1'/'0').
  for (const [boy, girl] of KNOWN_SEX_PAIRS) {
    const hasBoy = counts.has(boy);
    const hasGirl = counts.has(girl);
    if (hasBoy && hasGirl) {
      // '0' and '1' together is always ambiguous (G05a), never auto-decoded.
      if (boy === '1' && counts.has('0')) return {};
      return withWords({ [boy]: 'boy', [girl]: 'girl' }, codes);
    }
  }
  const words = withWords({}, codes);
  if (new Set(Object.values(words)).size === 2) return words;
  // Single-sex survey (for example, only girls: 'f', 'female', '2', 'fille', 'girl').
  if (codes.length === 1) {
    const only = codes[0] as string;
    if (only === '0' || only === 'g') return {};
    for (const [boy, girl] of KNOWN_SEX_PAIRS) {
      if (only === boy && boy !== 'g') return { [boy]: 'boy', [girl]: 'girl' };
      if (only === girl && girl !== 'g') return { [boy]: 'boy', [girl]: 'girl' };
    }
  }
  return {};
}

function withWords(known: Record<string, Sex>, codes: readonly string[]): Record<string, Sex> {
  const out = { ...known };
  for (const code of codes) {
    const sex = SEX_WORDS[code];
    if (sex && !(code in out)) out[code] = sex;
  }
  return out;
}

/** Applies a user's repair choice and returns a fresh mapping. */
export function applyRepair(mapping: Mapping, repair: Repair, answer?: string): Mapping {
  const next: Mapping = {
    ...mapping,
    columns: { ...mapping.columns },
    sexCodes: { ...mapping.sexCodes },
    scale: { ...mapping.scale },
    scaleRows: { ...mapping.scaleRows },
    leaveOutRows: [...mapping.leaveOutRows],
    confirmed: [...mapping.confirmed],
  };
  switch (repair.kind) {
    case 'scale':
      next.scale[repair.field] = repair.by;
      if (repair.field !== 'months')
        next.scaleRows = { ...next.scaleRows, [repair.field]: repair.rows ? [...repair.rows] : undefined };
      if (repair.field === 'months' && repair.by === 12) next.coarseAges = true;
      return next;
    case 'swap': {
      const a = next.columns[repair.a];
      const b = next.columns[repair.b];
      if (b === undefined) delete next.columns[repair.a];
      else next.columns[repair.a] = b;
      if (a === undefined) delete next.columns[repair.b];
      else next.columns[repair.b] = a;
      return next;
    }
    case 'swapSex': {
      const swapped: Record<string, Sex> = {};
      for (const [k, v] of Object.entries(next.sexCodes)) swapped[k] = v === 'boy' ? 'girl' : 'boy';
      next.sexCodes = swapped;
      return next;
    }
    case 'sexBoy': {
      if (repair.codes.length === 1 && answer === '') {
        next.sexCodes = { [repair.codes[0] as string]: 'girl' };
        return next;
      }
      const boy = answer ? cleanCode(answer) : repair.codes[0];
      if (boy) {
        const mapped: Record<string, Sex> = {};
        for (const c of repair.codes) mapped[cleanCode(c)] = cleanCode(c) === boy ? 'boy' : 'girl';
        next.sexCodes = mapped;
      }
      return next;
    }
    case 'dateOrder':
      if (answer === 'dmy' || answer === 'mdy' || answer === 'serial') next.dateOrder = answer;
      else if (repair.choices[0]) next.dateOrder = repair.choices[0];
      return next;
    case 'commaMode':
      next.commaMode = answer === 'thousands' ? 'thousands' : 'decimal';
      return next;
    case 'muacUnit':
      next.scale.muac = answer === 'cm' ? 10 : 1;
      return next;
    case 'leaveOut':
      next.leaveOutRows = [...new Set([...next.leaveOutRows, ...repair.rows])];
      return next;
    case 'choose':
      if (answer !== undefined) {
        const col = Number(answer);
        if (Number.isInteger(col) && col >= 0) next.columns[repair.field] = col;
      }
      return next;
    case 'confirm':
      if (!next.confirmed.includes(repair.id)) next.confirmed.push(repair.id);
      return next;
  }
}

const NO_VALUE = /^(na|n\/a|null|none|abs|absent|missing|\.|—|-+)$/i;

interface ParsedNum {
  value: number | null;
  decimalComma: boolean;
  ambiguousComma: boolean;
  invalid: boolean;
}

function parseNumber(raw: string, commaMode: Mapping['commaMode']): ParsedNum {
  const trimmed = normalizeDigits(raw).trim();
  if (!trimmed || NO_VALUE.test(trimmed)) {
    return { value: null, decimalComma: false, ambiguousComma: false, invalid: false };
  }
  // Strip trailing unit words such as "12.5 kg", "85.2 cm", "135 mm", "24 mois".
  const stripped = trimmed
    .replace(/\s*(kg|g|gr|cm|mm|m|mois|months?|ans?|years?|jours?|days?)\.?$/i, '')
    .trim();
  // Remove spaces used as thousands separators, e.g. "1 234".
  const compact = stripped.replace(/\u00a0/g, ' ');

  if (/^-?\d{1,3},\d{3}$/.test(compact)) {
    if (commaMode === 'decimal') {
      return {
        value: Number(compact.replace(',', '.')),
        decimalComma: true,
        ambiguousComma: false,
        invalid: false,
      };
    }
    if (commaMode === 'thousands') {
      return {
        value: Number(compact.replace(',', '')),
        decimalComma: false,
        ambiguousComma: false,
        invalid: false,
      };
    }
    return { value: null, decimalComma: false, ambiguousComma: true, invalid: false };
  }
  if (/^-?\d+,\d{1,2}$/.test(compact)) {
    return {
      value: Number(compact.replace(',', '.')),
      decimalComma: true,
      ambiguousComma: false,
      invalid: false,
    };
  }
  if (/^-?\d+(\.\d+)?$/.test(compact)) {
    const v = Number(compact);
    return {
      value: Number.isFinite(v) ? v : null,
      decimalComma: false,
      ambiguousComma: false,
      invalid: false,
    };
  }
  return { value: null, decimalComma: false, ambiguousComma: false, invalid: true };
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[mid] as number)
    : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

function parsePosition(raw: string): Position | null {
  const s = normalizeText(raw);
  if (!s) return null;
  if (s === 'l' || s === 'lying' || s === 'length' || s === 'recumbent' || s === 'c' || s === 'couche')
    return 'lying';
  if (s === 'h' || s === 's' || s === 'standing' || s === 'height' || s === 'd' || s === 'debout')
    return 'standing';
  return null;
}

function detectOedemaYes(rows: readonly string[][], startRow: number, col: number | undefined): Set<string> {
  if (col === undefined) return new Set();
  const seen = new Set<string>();
  for (let i = startRow; i < rows.length; i++) {
    const v = cleanCode(rows[i]?.[col] ?? '');
    if (v) seen.add(v);
  }
  const yes = new Set<string>(['y', 'yes', 'oui', 'true', '1', '+']);
  // 'o' means oui only when the other code in the column is 'n' or 'non'.
  if (seen.has('o') && (seen.has('n') || seen.has('non'))) yes.add('o');
  return yes;
}

/** "2 ans" or "400 jours" in a column of months would be read as 2 or 400 months. */
const OTHER_AGE_UNIT = /\d\s*(?:ans?|years?|yrs?|jours?|days?)\.?$/i;

const MISSING_CODES_ANY = new Set([999, 999.9, 9999, -9]);
const MISSING_CODES_KG_OR_AGE = new Set([99, 99.9, 999, 999.9, 9999, -9]);

/** Swapped sex check (spec 3.3.1): returns evidence score e > 0.5 when swapping sexes reduces HAZ+WAZ gap. */
function swappedSexEvidence(children: readonly Child[]): number | null {
  if (children.length < 150) return null;
  const fixed = fixedLimits();
  const gap = (swap: boolean): { haz: [number, number]; waz: [number, number] } | null => {
    const hazB: number[] = [];
    const hazG: number[] = [];
    const wazB: number[] = [];
    const wazG: number[] = [];
    for (const c of children) {
      if (c.sex === null) continue;
      const scored = scoreChild(swap ? { ...c, sex: c.sex === 'boy' ? 'girl' : 'boy' } : c);
      if (scored.z.haz !== null && !beyond(scored.z.haz, 'haz', fixed)) {
        (c.sex === 'boy' ? hazB : hazG).push(scored.z.haz);
      }
      if (scored.z.waz !== null && !beyond(scored.z.waz, 'waz', fixed)) {
        (c.sex === 'boy' ? wazB : wazG).push(scored.z.waz);
      }
    }
    const hb = moments(hazB);
    const hg = moments(hazG);
    const wb = moments(wazB);
    const wg = moments(wazG);
    if (!hb || !hg || !wb || !wg) return null;
    return {
      haz: [hb.mean - hg.mean, Math.sqrt(hb.sd ** 2 / hb.n + hg.sd ** 2 / hg.n)],
      waz: [wb.mean - wg.mean, Math.sqrt(wb.sd ** 2 / wb.n + wg.sd ** 2 / wg.n)],
    };
  };
  const asCoded = gap(false);
  const swapped = gap(true);
  if (!asCoded || !swapped) return null;
  const dCoded = Math.abs(asCoded.haz[0]) + Math.abs(asCoded.waz[0]);
  const dSwapped = Math.abs(swapped.haz[0]) + Math.abs(swapped.waz[0]);
  const seSum = asCoded.haz[1] + asCoded.waz[1];
  return seSum > 0 ? (dCoded - dSwapped) / seSum : null;
}

/** Reads a sheet using `mapping`, runs all guards G01-G18, and partitions every row into children or excluded. */
export function openSheet(sheet: Sheet, mapping: Mapping, options: { ages?: [number, number] } = {}): Opened {
  const [minAge, maxAge] = options.ages ?? [6, 60];
  if (!(minAge >= 0 && maxAge <= 60 && minAge < maxAge))
    throw new RangeError('Choose ages within 0–59 months.');
  const guards: GuardHit[] = [];
  const start = mapping.headerRow < 0 ? 0 : mapping.dataStartRow;
  const rowsRead = Math.max(0, sheet.rows.length - start);

  // G08: header notes (title rows, units row, joined header).
  if (mapping.headerNotes.length > 0) {
    guards.push({
      id: 'G08',
      level: 'note',
      rows: [],
      count: mapping.headerNotes.length,
      repair: null,
      facts: { kind: mapping.headerNotes.join(','), headerRow: sheet.firstRow + mapping.headerRow },
    });
  }

  // G18: too many rows (> 50,000).
  if (rowsRead > MAX_ROWS) {
    guards.push({
      id: 'G18',
      level: 'stop',
      rows: [],
      count: rowsRead,
      repair: null,
      facts: { reason: 'too-many-rows', rows: rowsRead },
    });
  }

  if (rowsRead > MAX_ROWS)
    return {
      children: [],
      guards,
      blocked: true,
      excluded: [],
      cells: [],
      rowsRead,
      missing: [],
      headers: mapping.headers,
    };
  // G01: missing header or required columns (sex, and either kg+cm or muac).
  const cols = mapping.columns;
  const hasWeightHeight = cols.kg !== undefined && cols.cm !== undefined;
  const hasMuac = cols.muac !== undefined;
  if (mapping.headerRow < 0 || cols.sex === undefined || (!hasWeightHeight && !hasMuac)) {
    const missingField: Field = cols.sex === undefined ? 'sex' : cols.kg === undefined ? 'kg' : 'cm';
    guards.push({
      id: 'G01',
      level: 'stop',
      rows: [],
      count: 1,
      repair: { kind: 'choose', field: missingField },
      facts: {
        noHeader: mapping.headerRow < 0 ? 1 : 0,
        missingSex: cols.sex === undefined ? 1 : 0,
        missingMeasurements: !hasWeightHeight && !hasMuac ? 1 : 0,
      },
    });
    return {
      children: [],
      guards,
      blocked: true,
      excluded: [],
      cells: [],
      rowsRead,
      missing: missingPercent({ sex: 0, age: 0, kg: 0, cm: 0, muac: 0 }, 0),
      headers: mapping.headers,
    };
  }

  // Inspect dates for G07 before reading rows.
  const dateCols = [cols.measured, cols.born].filter((c): c is number => c !== undefined);
  const dateOrder = mapping.dateOrder;
  const dateOrders = new Map<number, Mapping['dateOrder']>();
  // Columns whose date layout is still in doubt: their cells are not unreadable, only undecided.
  const undecidedDates = new Set<number>();
  for (const dcol of dateCols) {
    const info = inspectDateColumn(sheet.rows, start, sheet.firstRow, dcol);
    dateOrders.set(dcol, info.order ?? mapping.dateOrder);
    if (info.mixedRows.length > 0) {
      undecidedDates.add(dcol);
      guards.push({
        id: 'G07',
        level: 'stop',
        rows: info.mixedRows.slice(0, 20),
        count: info.mixedRows.length,
        repair: null,
        facts: { kind: 'mixed-formats' },
      });
    } else if (info.serialRows.length > 0 && dateOrder !== 'serial') {
      undecidedDates.add(dcol);
      guards.push({
        id: 'G07',
        level: 'stop',
        rows: info.serialRows.slice(0, 20),
        count: info.serialRows.length,
        repair: { kind: 'dateOrder', choices: ['serial'] },
        facts: { kind: 'serials' },
      });
    } else if (info.ambiguousRows.length > 0 && dateOrder === null) {
      undecidedDates.add(dcol);
      guards.push({
        id: 'G07',
        level: 'stop',
        rows: info.ambiguousRows.slice(0, 20),
        count: info.ambiguousRows.length,
        repair: { kind: 'dateOrder', choices: ['dmy', 'mdy'] },
        facts: { kind: 'ambiguous', sample: info.ambiguousSample ?? '' },
      });
    }
  }

  // Inspect sex codes (G05a).
  const sexCounts = new Map<string, number>();
  let totalNonEmptySex = 0;
  for (let i = start; i < sheet.rows.length; i++) {
    if (isBlankRow(sheet.rows[i] as string[])) continue;
    const code = cleanCode(sheet.rows[i]?.[cols.sex] ?? '');
    if (!code) continue;
    totalNonEmptySex++;
    sexCounts.set(code, (sexCounts.get(code) ?? 0) + 1);
  }
  const sexMap: Record<string, Sex> = Object.create(null);
  for (const [k, v] of Object.entries(mapping.sexCodes)) sexMap[cleanCode(k)] = v;
  const unknownSexCodes = [...sexCounts.keys()].filter((c) => !(c in sexMap));
  const unknownSexRows = unknownSexCodes.reduce((sum, c) => sum + (sexCounts.get(c) ?? 0), 0);
  const rowsWithUnknownSex: number[] = [];
  for (let i = start; i < sheet.rows.length && unknownSexRows > 0; i++) {
    const code = cleanCode(sheet.rows[i]?.[cols.sex] ?? '');
    if (code && !(code in sexMap)) rowsWithUnknownSex.push(sheet.firstRow + i);
  }
  if (
    totalNonEmptySex > 0 &&
    (Object.keys(sexMap).length === 0 || unknownSexRows / totalNonEmptySex >= 0.05)
  ) {
    const topCodes = [...sexCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([c]) => c);
    guards.push({
      id: 'G05a',
      level: 'stop',
      rows: rowsWithUnknownSex.slice(0, 20),
      count: unknownSexRows,
      repair: sexCounts.size > 2 ? null : { kind: 'sexBoy', codes: topCodes },
      facts: { codes: sexCounts.size, a: topCodes[0] ?? '', b: topCodes[1] ?? '' },
    });
  }

  // Raw numeric pass to check G02, G03, G04, G06, G09, G10, G18 (bad weights).
  const rawKg: { row: number; v: number }[] = [];
  const rawCm: { row: number; v: number }[] = [];
  const rawMuac: { row: number; v: number }[] = [];
  const rawMonths: { row: number; v: number }[] = [];
  const commaRows: number[] = [];
  const ambiguousCommaRows: { row: number; sample: string }[] = [];
  const badWeightRows: number[] = [];

  for (let i = start; i < sheet.rows.length; i++) {
    const row = sheet.rows[i] as string[];
    if (isBlankRow(row)) continue;
    const excelRow = sheet.firstRow + i;
    const readCol = (c: number | undefined, list: { row: number; v: number }[], checkAmbig: boolean) => {
      if (c === undefined) return;
      const raw = row[c] ?? '';
      const p = parseNumber(raw, mapping.commaMode);
      if (p.decimalComma) commaRows.push(excelRow);
      if (checkAmbig && p.ambiguousComma) ambiguousCommaRows.push({ row: excelRow, sample: raw.trim() });
      if (p.value !== null && p.value > 0 && !MISSING_CODES_ANY.has(p.value))
        list.push({ row: excelRow, v: p.value });
    };
    readCol(cols.kg, rawKg, true);
    readCol(cols.cm, rawCm, true);
    readCol(cols.muac, rawMuac, false);
    readCol(cols.months, rawMonths, false);
    if (cols.weighting !== undefined) {
      const rawW = (row[cols.weighting] ?? '').trim();
      if (!rawW) badWeightRows.push(excelRow);
      else {
        const pw = parseNumber(rawW, mapping.commaMode);
        if (pw.value === null || pw.value < 0 || pw.invalid || pw.ambiguousComma)
          badWeightRows.push(excelRow);
      }
    }
  }

  if (badWeightRows.length > 0) {
    guards.push({
      id: 'G18',
      level: 'stop',
      rows: badWeightRows.slice(0, 20),
      count: badWeightRows.length,
      repair: null,
      facts: { reason: 'bad-weighting' },
    });
  }
  if (commaRows.length > 0) {
    guards.push({
      id: 'G09',
      level: 'note',
      rows: commaRows.slice(0, 20),
      count: new Set(commaRows).size,
      repair: null,
      facts: {},
    });
  }
  if (ambiguousCommaRows.length > 0) {
    guards.push({
      id: 'G10',
      level: 'stop',
      rows: ambiguousCommaRows.slice(0, 20).map((x) => x.row),
      count: ambiguousCommaRows.length,
      repair: { kind: 'commaMode' },
      facts: { sample: ambiguousCommaRows[0]?.sample ?? '' },
    });
  }

  // G02: height units (metres, millimetres, or mixed metres/cm).
  const medCm = median(rawCm.map((x) => x.v));
  const medKg = median(rawKg.map((x) => x.v));
  if (mapping.scale.cm === undefined && medCm !== null) {
    const below3 = rawCm.filter((x) => x.v < 3);
    if (
      !mapping.confirmed.includes('G02') &&
      below3.length &&
      below3.length < rawCm.length &&
      rawCm.some((x) => x.v >= 35 && x.v <= 150)
    ) {
      const rows = below3.map((x) => x.row);
      guards.push({
        id: 'G02',
        level: 'stop',
        rows,
        count: rows.length,
        repair: { kind: 'scale', field: 'cm', by: 100, rows },
        facts: { kind: 'mixed', count: rows.length },
      });
    } else if (medCm >= 0.3 && medCm <= 1.5) {
      guards.push({
        id: 'G02',
        level: 'stop',
        rows: rawCm.slice(0, 10).map((x) => x.row),
        count: rawCm.length,
        repair: { kind: 'scale', field: 'cm', by: 100 },
        facts: { kind: 'metres', median: Number(medCm.toFixed(2)) },
      });
    } else if (medCm >= 300 && medCm <= 1500) {
      guards.push({
        id: 'G02',
        level: 'stop',
        rows: rawCm.slice(0, 10).map((x) => x.row),
        count: rawCm.length,
        repair: { kind: 'scale', field: 'cm', by: 0.1 },
        facts: { kind: 'millimetres', median: Number(medCm.toFixed(1)) },
      });
    }
  }

  // G03: weight in grams, or weight & height swapped.
  if (mapping.scale.kg === undefined && medKg !== null) {
    const grams = rawKg.filter((x) => x.v >= 500 && x.v <= 60_000).map((x) => x.row);
    if (
      !mapping.confirmed.includes('G03') &&
      grams.length > 0 &&
      rawKg.some((x) => !outsidePlain('kg', x.v))
    ) {
      guards.push({
        id: 'G03',
        level: 'stop',
        rows: grams,
        count: grams.length,
        repair: { kind: 'scale', field: 'kg', by: 0.001, rows: grams },
        facts: { kind: 'mixed' },
      });
    } else if (medKg > 500) {
      guards.push({
        id: 'G03',
        level: 'stop',
        rows: rawKg.slice(0, 10).map((x) => x.row),
        count: rawKg.length,
        repair: { kind: 'scale', field: 'kg', by: 0.001 },
        facts: { kind: 'grams', median: Math.round(medKg) },
      });
    } else if (medCm !== null && medCm > 2 && medKg > medCm) {
      guards.push({
        id: 'G03',
        level: 'stop',
        rows: [],
        count: rawKg.length,
        repair: { kind: 'swap', a: 'kg', b: 'cm' },
        facts: { kind: 'swapped', medianKg: Number(medKg.toFixed(1)), medianCm: Number(medCm.toFixed(1)) },
      });
    }
  }

  // G04: MUAC units (mm vs cm).
  let muacScale = mapping.scale.muac;
  const medMuac = median(rawMuac.map((x) => x.v));
  if (cols.muac !== undefined && medMuac !== null && muacScale === undefined) {
    // The two ranges do not overlap, so a reading that fits one of them cannot be the other unit.
    const inCm = rawMuac.filter((x) => x.v >= 5 && x.v <= 35).map((x) => x.row);
    if (
      !mapping.confirmed.includes('G04') &&
      inCm.length > 0 &&
      rawMuac.some((x) => !outsidePlain('muac', x.v))
    ) {
      guards.push({
        id: 'G04',
        level: 'stop',
        rows: inCm,
        count: inCm.length,
        repair: { kind: 'scale', field: 'muac', by: 10, rows: inCm },
        facts: { kind: 'mixed' },
      });
    } else if (medMuac >= 80 && medMuac <= 260) {
      muacScale = 1;
      guards.push({
        id: 'G04',
        level: 'note',
        rows: [],
        count: rawMuac.length,
        repair: null,
        facts: { unit: 'mm', median: Math.round(medMuac) },
      });
    } else if (medMuac >= 8 && medMuac <= 26) {
      muacScale = 10;
      guards.push({
        id: 'G04',
        level: 'note',
        rows: [],
        count: rawMuac.length,
        repair: null,
        facts: { unit: 'cm', median: Number(medMuac.toFixed(1)) },
      });
    } else {
      guards.push({
        id: 'G04',
        level: 'stop',
        rows: [],
        count: rawMuac.length,
        repair: { kind: 'muacUnit' },
        facts: { unit: 'unknown', median: Number(medMuac.toFixed(1)) },
      });
    }
  }

  // G06: age in years or days (only when not computed from dates).
  const hasBothDates = cols.born !== undefined && cols.measured !== undefined;
  if (!hasBothDates && mapping.scale.months === undefined && rawMonths.length > 0) {
    const validAges = rawMonths.map((x) => x.v).filter((v) => !MISSING_CODES_KG_OR_AGE.has(v));
    const maxAgeVal = validAges.length > 0 ? Math.max(...validAges) : null;
    const medAgeVal = median(validAges);
    if (validAges.length >= 20 && maxAgeVal !== null && maxAgeVal <= 5) {
      guards.push({
        id: 'G06',
        level: 'stop',
        rows: [],
        count: validAges.length,
        repair: { kind: 'scale', field: 'months', by: 12 },
        facts: { kind: 'years', max: maxAgeVal },
      });
    } else if (medAgeVal !== null && medAgeVal > 60 && medAgeVal <= 1900) {
      guards.push({
        id: 'G06',
        level: 'stop',
        rows: [],
        count: validAges.length,
        repair: { kind: 'scale', field: 'months', by: 1 / DAYS_PER_MONTH },
        facts: { kind: 'days', median: Math.round(medAgeVal) },
      });
    }
  }

  // Parse all rows into Children / excluded, collecting G11, G12, G13, G14, G15, G16, and date-gap G07.
  const oedemaYes = detectOedemaYes(sheet.rows, start, cols.oedema);
  if (cols.oedema !== undefined) {
    const no = new Set(['n', 'no', 'non', 'false', '0', '2', 'na', 'n a', '99', '999']);
    const unknown: number[] = [];
    for (let i = start; i < sheet.rows.length; i++) {
      const raw = sheet.rows[i]?.[cols.oedema]?.trim();
      if (raw && raw !== '-' && !oedemaYes.has(cleanCode(raw)) && !no.has(cleanCode(raw)))
        unknown.push(sheet.firstRow + i);
    }
    if (unknown.length)
      guards.push({
        id: 'G01',
        level: 'stop',
        rows: unknown.slice(0, 20),
        count: unknown.length,
        repair: null,
        facts: { reason: 'oedema-code' },
      });
  }
  const leaveOut = new Set(mapping.leaveOutRows);
  const scaleRowSets = {
    kg: mapping.scaleRows?.kg ? new Set(mapping.scaleRows.kg) : null,
    cm: mapping.scaleRows?.cm ? new Set(mapping.scaleRows.cm) : null,
    muac: mapping.scaleRows?.muac ? new Set(mapping.scaleRows.muac) : null,
  };
  const children: Child[] = [];
  const excluded: Opened['excluded'] = [];
  const blankRows: number[] = [];
  const cells: CellNote[] = [];
  const filled: Partial<Record<Field, number>> = {};
  const dateGaps: { row: number; diff: number }[] = [];
  const missingCounts: Record<CompletenessField, number> = { sex: 0, age: 0, kg: 0, cm: 0, muac: 0 };
  let nonBlankCount = 0;

  // Track cluster -> set of strata for G16.
  const clusterStrata = new Map<string, Set<string>>();

  for (let i = start; i < sheet.rows.length; i++) {
    const row = sheet.rows[i] as string[];
    const excelRow = sheet.firstRow + i;
    if (isBlankRow(row)) {
      blankRows.push(excelRow);
      excluded.push({ row: excelRow, reason: 'blank' });
      continue;
    }
    nonBlankCount++;
    if (leaveOut.has(excelRow)) {
      excluded.push({ row: excelRow, reason: 'left-out-by-user' });
      continue;
    }

    const cell = (f: Field): string => {
      const idx = cols[f];
      return idx === undefined ? '' : (row[idx] ?? '').trim();
    };

    const sexCode = cleanCode(cell('sex'));
    const sex: Sex | null = sexCode ? (sexMap[sexCode] ?? null) : null;

    const setAside = (field: Field, problem: CellNote['problem']) =>
      cells.push({ row: excelRow, field, raw: cell(field), problem });
    const count = (field: Field) => {
      filled[field] = (filled[field] ?? 0) + 1;
    };

    const readDate = (field: 'measured' | 'born'): string | null => {
      const col = cols[field];
      if (col === undefined || cell(field) === '') return null;
      count(field);
      const iso = toIsoDate(cell(field), dateOrders.get(col) ?? null);
      if (iso === null && !undecidedDates.has(col))
        setAside(field, NO_VALUE.test(cell(field)) ? 'missing-code' : 'unreadable');
      return iso;
    };
    const measured = readDate('measured');
    const born = readDate('born');

    /** A number that is there, can be read and is no code for "missing". */
    const readNumber = (
      field: 'months' | 'kg' | 'cm' | 'muac',
      codes: ReadonlySet<number>,
    ): number | null => {
      if (cols[field] === undefined || cell(field) === '') return null;
      count(field);
      const p = parseNumber(cell(field), mapping.commaMode);
      const otherUnit = field === 'months' && OTHER_AGE_UNIT.test(cell(field));
      if (p.invalid || otherUnit || (p.ambiguousComma && field !== 'kg' && field !== 'cm')) {
        setAside(field, 'unreadable');
        return null;
      }
      if (p.value !== null && codes.has(p.value)) {
        setAside(field, 'missing-code');
        return null;
      }
      return p.value;
    };
    /** The same in kg, cm or mm, or `null` when it is outside the plain limits. */
    const readMeasure = (field: 'kg' | 'cm' | 'muac', codes: ReadonlySet<number>): number | null => {
      let value = readNumber(field, codes);
      if (value === null) return null;
      const scale = field === 'muac' ? muacScale : mapping.scale[field];
      const only = scaleRowSets[field];
      if (scale !== undefined && (!only || only.has(excelRow))) value *= scale;
      if (!outsidePlain(field, value)) return value;
      setAside(field, 'outside-limits');
      return null;
    };

    let typedMonths = readNumber('months', MISSING_CODES_KG_OR_AGE);
    if (typedMonths !== null && mapping.scale.months !== undefined) typedMonths *= mapping.scale.months;

    let ageDays: number | null = null;
    let months: number | null = null;
    if (born !== null && measured !== null) {
      const diffDays = daysBetween(born, measured);
      if (diffDays !== null) {
        ageDays = diffDays;
        months = diffDays / DAYS_PER_MONTH;
        if (typedMonths !== null) {
          dateGaps.push({ row: excelRow, diff: Math.abs(typedMonths - months) });
        }
      }
    }
    if (months === null && typedMonths !== null) {
      months = typedMonths;
      ageDays = mapping.coarseAges ? null : months >= 0 ? ageInDays(months) : null;
    }

    const kg = readMeasure('kg', MISSING_CODES_KG_OR_AGE);
    const cm = readMeasure('cm', MISSING_CODES_ANY);
    const muacMm = readMeasure('muac', MISSING_CODES_ANY);

    if (sex === null) missingCounts.sex++;
    if (months === null) missingCounts.age++;
    if (kg === null) missingCounts.kg++;
    if (cm === null) missingCounts.cm++;
    if (muacMm === null) missingCounts.muac++;

    const oedema = cols.oedema !== undefined && oedemaYes.has(cleanCode(cell('oedema')));
    const position = cols.position !== undefined ? parsePosition(cell('position')) : null;
    if (cell('position') !== '' && position === null) setAside('position', 'unreadable');
    const cluster = cols.cluster !== undefined ? cell('cluster') || null : null;
    const team = cols.team !== undefined ? cell('team') || null : null;
    const stratum = cols.stratum !== undefined ? cell('stratum') || null : null;
    const household = cols.household !== undefined ? cell('household') || null : null;
    const label = cols.child !== undefined ? cell('child') || null : null;
    const weightVal =
      cols.weighting !== undefined ? parseNumber(cell('weighting'), mapping.commaMode).value : null;
    const weighting = weightVal !== null && weightVal >= 0 ? weightVal : 1;

    if (cluster !== null && stratum !== null) {
      let s = clusterStrata.get(cluster);
      if (!s) {
        s = new Set();
        clusterStrata.set(cluster, s);
      }
      s.add(stratum);
    }

    // Apply eligibility rules (3.4) with a single fixed reason per excluded row.
    if (sex === null) {
      excluded.push({ row: excelRow, reason: 'no-sex', value: cell('sex') || undefined });
      continue;
    }
    if (months !== null) {
      if (months < 0 && born !== null) {
        excluded.push({ row: excelRow, reason: 'born-after-visit', value: cell('born') });
        continue;
      }
      if (months < minAge) {
        excluded.push({ row: excelRow, reason: 'age-below' });
        continue;
      }
      if (months >= maxAge) {
        excluded.push({ row: excelRow, reason: 'age-above' });
        continue;
      }
    } else if (cm === null || cm < 65 || cm > 110) {
      excluded.push({ row: excelRow, reason: 'age-unknown-height-outside' });
      continue;
    }
    if (kg === null && cm === null && muacMm === null && !oedema) {
      excluded.push({ row: excelRow, reason: 'no-measurement' });
      continue;
    }

    children.push({
      row: excelRow,
      sex,
      ageDays,
      months,
      kg,
      cm,
      muacMm,
      position,
      oedema,
      cluster,
      team,
      stratum,
      measured,
      household,
      label,
      weighting,
    });
  }

  // Date vs typed age gap (G07).
  if (dateGaps.length > 0) {
    const medGap = median(dateGaps.map((g) => g.diff));
    if (medGap !== null && medGap > 1.5) {
      guards.push({
        id: 'G07',
        level: 'stop',
        rows: dateGaps
          .filter((g) => g.diff > 1.5)
          .slice(0, 20)
          .map((g) => g.row),
        count: dateGaps.length,
        repair: null,
        facts: { kind: 'age-mismatch', medianMonths: Number(medGap.toFixed(1)) },
      });
    } else {
      const over1 = dateGaps.filter((g) => g.diff > 1);
      if (over1.length > 0) {
        guards.push({
          id: 'G07',
          level: 'note',
          rows: over1.slice(0, 20).map((g) => g.row),
          count: over1.length,
          repair: null,
          facts: { kind: 'single-age-gaps' },
        });
      }
    }
  }

  // G11: blank rows skipped.
  if (blankRows.length > 0) {
    guards.push({
      id: 'G11',
      level: 'note',
      rows: blankRows.slice(0, 20),
      count: blankRows.length,
      repair: null,
      facts: {},
    });
  }

  // G14: outside plain limits, or a code for a missing value. G19: typed in, but not a number or a date we can read.
  // Both list the rows, and both stop when a column loses too much to be trusted without a word from the user.
  // While a unit is still in doubt, the unit is the question to ask, not the values it pushes out of range.
  if (!guards.some((g) => g.level === 'stop' && ['G02', 'G03', 'G04'].includes(g.id))) {
    for (const [id, problems, stoppers] of [
      ['G14', ['outside-limits', 'missing-code'], ['outside-limits']],
      ['G19', ['unreadable'], ['unreadable']],
    ] as const) {
      const own = cells.filter((c) => (problems as readonly string[]).includes(c.problem));
      if (own.length === 0) continue;
      const heavy = own.filter((c) => (stoppers as readonly string[]).includes(c.problem));
      const tooMany = ALL_FIELDS.find((f) => {
        const n = heavy.filter((c) => c.field === f).length;
        return f !== 'position' && n >= FEWEST_LOST_CELLS && n / (filled[f] ?? 1) > MOST_LOST_SHARE;
      });
      const stop = tooMany !== undefined && !mapping.confirmed.includes(id);
      const shown = stop ? heavy.filter((c) => c.field === tooMany) : own;
      const rows = [...new Set(shown.map((c) => c.row))];
      guards.push({
        id,
        level: stop ? 'stop' : 'note',
        rows: rows.slice(0, 50),
        count: rows.length,
        repair: stop ? { kind: 'confirm', id } : null,
        facts: {
          field: shown[0]?.field ?? '',
          sample: shown[0]?.raw ?? '',
          of: filled[tooMany ?? 'kg'] ?? 0,
        },
      });
    }
  }

  // G20: without a column for swelling of both feet, no rate and no reminder can know about it.
  if (cols.oedema === undefined) {
    const near = mapping.headers.findIndex(
      (h, i) => /dem|enfl|gonfl|swell/.test(normalizeText(h)) && !Object.values(cols).includes(i),
    );
    guards.push({
      id: 'G20',
      level: 'note',
      rows: [],
      count: 0,
      repair: { kind: 'choose', field: 'oedema' },
      facts: near >= 0 ? { near: mapping.headers[near] as string } : {},
    });
  }

  // G12 & G13: duplicate rows (same sex, age, weight and height).
  const seenKey = new Map<string, number>();
  const duplicateSeconds: number[] = [];
  const firstPair: [number, number] | null = (() => {
    let found: [number, number] | null = null;
    for (const c of children) {
      if (c.sex === null || c.months === null) continue;
      if (c.kg === null || c.cm === null) continue;
      const key = `${c.sex}|${c.months.toFixed(2)}|${c.kg}|${c.cm}`;
      const prev = seenKey.get(key);
      if (prev !== undefined) {
        duplicateSeconds.push(c.row);
        if (!found) found = [prev, c.row];
      } else {
        seenKey.set(key, c.row);
      }
    }
    return found;
  })();

  if (duplicateSeconds.length > 0 && nonBlankCount > 0) {
    const dupShare = duplicateSeconds.length / nonBlankCount;
    if (dupShare > 0.05 && !mapping.confirmed.includes('G13')) {
      guards.push({
        id: 'G13',
        level: 'stop',
        rows: duplicateSeconds,
        count: duplicateSeconds.length,
        repair: { kind: 'leaveOut', rows: duplicateSeconds },
        facts: { percent: Number((dupShare * 100).toFixed(1)) },
      });
    } else if (firstPair) {
      guards.push({
        id: 'G12',
        level: 'note',
        rows: duplicateSeconds,
        count: duplicateSeconds.length,
        repair: { kind: 'leaveOut', rows: duplicateSeconds },
        facts: { a: firstPair[0], b: firstPair[1] },
      });
    }
  }

  const incompleteDesign = children.filter(
    (c) =>
      (cols.cluster !== undefined && c.cluster === null) ||
      (cols.stratum !== undefined && c.stratum === null),
  );
  if (incompleteDesign.length)
    guards.push({
      id: 'G15',
      level: 'stop',
      rows: incompleteDesign.slice(0, 20).map((c) => c.row),
      count: incompleteDesign.length,
      repair: null,
      facts: { reason: 'incomplete-design' },
    });
  // G15: no cluster column.
  if (cols.cluster === undefined) {
    guards.push({
      id: 'G15',
      level: 'note',
      rows: [],
      count: 0,
      repair: { kind: 'choose', field: 'cluster' },
      facts: {},
    });
  }

  // G16: same cluster number in two strata.
  const sharedClusters = [...clusterStrata.entries()].filter(([, s]) => s.size > 1).map(([cl]) => cl);
  if (sharedClusters.length > 0) {
    guards.push({
      id: 'G16',
      level: 'note',
      rows: [],
      count: sharedClusters.length,
      repair: null,
      facts: { sample: sharedClusters[0] ?? '' },
    });
  }

  // Only run z-score-based guards (G05b, G17) when no unit/column stop already fired.
  const hasEarlierStop = guards.some((g) => g.level === 'stop');
  if (!hasEarlierStop && children.length > 0) {
    // G17: > 20% beyond fixed limits on any index (for indices with at least 10 known scores).
    if (!mapping.confirmed.includes('G17')) {
      const fixed = fixedLimits();
      const scored = children.map((c) => scoreChild(c));
      let worstPercent = 0;
      let worstIndex = '';
      for (const idx of ['haz', 'waz', 'whz', 'bmiz'] as const) {
        let known = 0;
        let out = 0;
        for (const s of scored) {
          if (s.z[idx] === null) continue;
          known++;
          if (beyond(s.z[idx], idx, fixed)) out++;
        }
        if (known >= 10) {
          const pct = (100 * out) / known;
          if (pct > worstPercent) {
            worstPercent = pct;
            worstIndex = idx;
          }
        }
      }
      if (worstPercent > 20) {
        guards.push({
          id: 'G17',
          level: 'stop',
          rows: [],
          count: children.length,
          repair: { kind: 'confirm', id: 'G17' },
          facts: { percent: Number(worstPercent.toFixed(1)), index: worstIndex },
        });
      }
    }

    // G05b: swapped sex detection (3.3.1).
    if (!mapping.confirmed.includes('G05b')) {
      const ev = swappedSexEvidence(children);
      if (ev !== null && ev > 0.5) {
        guards.push({
          id: 'G05b',
          level: 'stop',
          rows: [],
          count: children.length,
          repair: { kind: 'swapSex' },
          facts: { evidence: Number(ev.toFixed(2)) },
        });
      }
    }
  }

  if (children.length === 0 && !guards.some((g) => g.level === 'stop')) {
    guards.push({
      id: 'G01',
      level: 'stop',
      rows: [],
      count: 0,
      repair: null,
      facts: { reason: 'no-eligible' },
    });
  }
  const blocked = guards.some((g) => g.level === 'stop');
  return {
    children,
    guards,
    blocked,
    excluded,
    cells,
    rowsRead,
    missing: missingPercent(missingCounts, nonBlankCount),
    headers: mapping.headers,
  };
}
