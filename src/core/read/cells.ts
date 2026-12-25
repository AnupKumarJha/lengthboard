// SPDX-License-Identifier: GPL-3.0-or-later
/** What happened to single cells: which ones were set aside, and why. Nothing a person typed may vanish without a trace. */
import type { ExclusionReason, Field, Opened } from './mapping.ts';

/** Our own limits for typing slips. Outside them a value counts as missing. */
export const PLAIN_LIMITS = { kg: [0.5, 60], cm: [35, 150], muac: [50, 350] } as const;

export const outsidePlain = (field: keyof typeof PLAIN_LIMITS, value: number): boolean =>
  value < PLAIN_LIMITS[field][0] || value > PLAIN_LIMITS[field][1];

export type CellProblem = 'outside-limits' | 'missing-code' | 'unreadable';

/** One cell that now counts as missing. */
export interface CellNote {
  row: number;
  field: Field;
  /** As typed in the file. */
  raw: string;
  problem: CellProblem;
}

export interface SetAside {
  row: number;
  text: string;
}

type Lang = 'en' | 'fr';

const NAMES: Record<Lang, Partial<Record<Field, string>>> = {
  en: {
    kg: 'weight',
    cm: 'height',
    muac: 'arm circumference',
    months: 'age',
    born: 'date of birth',
    measured: 'survey date',
    position: 'lying or standing',
  },
  fr: {
    kg: 'poids',
    cm: 'taille',
    muac: 'PB',
    months: 'âge',
    born: 'date de naissance',
    measured: 'date d’enquête',
    position: 'couché ou debout',
  },
};

const LIMIT_TEXT: Record<Lang, Record<keyof typeof PLAIN_LIMITS, string>> = {
  en: { kg: 'outside 0.5–60 kg', cm: 'outside 35–150 cm', muac: 'outside 50–350 mm' },
  fr: { kg: 'hors de 0,5–60 kg', cm: 'hors de 35–150 cm', muac: 'hors de 50–350 mm' },
};

export const cellFieldName = (field: Field, lang: Lang): string => NAMES[lang][field] ?? field;

/** "weight 112: outside 0.5–60 kg, counted as missing" */
export function cellText(note: CellNote, lang: Lang): string {
  const fr = lang === 'fr';
  const what = `${cellFieldName(note.field, lang)} ${fr ? `« ${note.raw} »` : `“${note.raw}”`}`;
  const why =
    note.problem === 'outside-limits' && note.field in PLAIN_LIMITS
      ? LIMIT_TEXT[lang][note.field as keyof typeof PLAIN_LIMITS]
      : note.problem === 'missing-code'
        ? fr
          ? 'code de valeur manquante'
          : 'a code for a missing value'
        : fr
          ? 'illisible'
          : 'cannot be read';
  return fr ? `${what} : ${why}, compté comme manquant` : `${what}: ${why}, counted as missing`;
}

const REASONS: Record<Lang, Record<ExclusionReason, string>> = {
  en: {
    blank: 'blank row',
    'no-sex': 'no sex code we can read',
    'born-after-visit': 'born after the survey date',
    'age-below': 'younger than the ages analysed',
    'age-above': 'older than the ages analysed',
    'age-unknown-height-outside': 'age unknown, and height not between 65 and 110 cm',
    'left-out-by-user': 'left out by you as a possible duplicate',
    'no-measurement': 'no measurement we can use',
  },
  fr: {
    blank: 'ligne vide',
    'no-sex': 'aucun code de sexe lisible',
    'born-after-visit': 'date de naissance après la date d’enquête',
    'age-below': 'plus jeune que les âges analysés',
    'age-above': 'plus âgé que les âges analysés',
    'age-unknown-height-outside': 'âge inconnu et taille hors de 65–110 cm',
    'left-out-by-user': 'écartée par vous comme doublon possible',
    'no-measurement': 'aucune mesure utilisable',
  },
};

/** The reason a row was left out, in words, with what the cell said when that explains it. */
export function exclusionText(ex: { reason: ExclusionReason; value?: string }, lang: Lang): string {
  const said = ex.value ? (lang === 'fr' ? ` (« ${ex.value} »)` : ` (“${ex.value}”)`) : '';
  return `${REASONS[lang][ex.reason]}${said}`;
}

/** Every row that was left out, and every cell counted as missing, in file order. Blank rows are not listed. */
export function setAside(opened: Opened, lang: Lang): SetAside[] {
  const out: SetAside[] = [];
  for (const ex of opened.excluded) {
    if (ex.reason === 'blank') continue;
    const tail = lang === 'fr' ? ', ligne écartée' : ', row left out';
    out.push({ row: ex.row, text: `${exclusionText(ex, lang)}${tail}` });
  }
  for (const note of opened.cells) out.push({ row: note.row, text: cellText(note, lang) });
  return out.sort((a, b) => a.row - b.row);
}
