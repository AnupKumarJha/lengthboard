// SPDX-License-Identifier: GPL-3.0-or-later
/** What the command line says around the numbers: doubts, rows left out, and what to do next. */
import {
  cellFieldName,
  cellText,
  clusterName,
  digitStory,
  type ExclusionReason,
  exclusionText,
  FEWEST_IN_UNIT,
  type GuardHit,
  lastDigits,
  type Opened,
  type Scored,
  type Survey,
  type UnitFinding,
  type UnitReport,
} from '../core/index.ts';
import { guardText } from '../i18n/guard-text.ts';
import { dicts, fmt, fmtNum, fmtPct, type Lang } from '../i18n/index.ts';

const SHOWN = 12;

export function rowList(rows: readonly number[], lang: Lang, total = rows.length): string {
  const more = total - Math.min(rows.length, SHOWN);
  const tail = more > 0 ? (lang === 'fr' ? ` et ${more} de plus` : ` and ${more} more`) : '';
  return `${fmt(dicts[lang].tonight.illRows, { rows: rows.slice(0, SHOWN).join(', ') })}${tail}`;
}

/** The answers `--accept` takes for one guard, or an empty list when only the file or the mapping can settle it. */
export function answersFor(g: GuardHit): { answer: string; does: Record<Lang, string> }[] {
  const r = dicts;
  const say = (pick: (d: (typeof dicts)['en']['mapping']['repairs']) => string): Record<Lang, string> => ({
    en: fmt(pick(r.en.mapping.repairs), { n: g.count }),
    fr: fmt(pick(r.fr.mapping.repairs), { n: g.count }),
  });
  const keep = { answer: 'keep', does: say((d) => d.confirmRight) };
  const missing = { answer: 'missing', does: say((d) => d.countMissing) };
  switch (g.repair?.kind) {
    case 'scale': {
      const { field, by, rows } = g.repair;
      const does = say((d) =>
        field === 'kg'
          ? rows
            ? d.scaleKgMixed
            : d.scaleKg001
          : field === 'muac'
            ? d.scaleMuacMixed
            : field === 'months'
              ? by === 12
                ? d.scaleYears
                : d.scaleDays
              : rows
                ? d.scaleCmMixed
                : by === 100
                  ? d.scaleCm100
                  : d.scaleCm01,
      );
      return rows ? [{ answer: '', does }, missing] : [{ answer: '', does }];
    }
    case 'swap':
      return [{ answer: '', does: say((d) => d.swapKgCm) }];
    case 'swapSex':
      return [{ answer: '', does: say((d) => d.swapSex) }, keep];
    case 'sexBoy':
      return g.repair.codes.map((code) => ({
        answer: code,
        does: { en: `"${code}" means boy`, fr: `« ${code} » veut dire garçon` },
      }));
    case 'dateOrder':
      return g.repair.choices.map((c) => ({ answer: c, does: say((d) => d[c]) }));
    case 'commaMode':
      return [
        { answer: 'decimal', does: say((d) => d.decimal) },
        { answer: 'thousands', does: say((d) => d.thousands) },
      ];
    case 'muacUnit':
      return [
        { answer: 'mm', does: say((d) => d.muacMm) },
        { answer: 'cm', does: say((d) => d.muacCm) },
      ];
    case 'leaveOut':
      return [
        { answer: '', does: say((d) => d.leaveOutDup) },
        { answer: 'keep', does: say((d) => d.keepDup) },
      ];
    case 'confirm':
      return [{ answer: '', does: g.id === 'G17' ? say((d) => d.confirmG17) : say((d) => d.countMissing) }];
    default:
      return [];
  }
}

/** Why a file was stopped: every open question, its rows, and what to type next. */
export function blockedText(guards: readonly GuardHit[], lang: Lang): string {
  const fr = lang === 'fr';
  const lines = [
    fr
      ? 'Arrêt : le fichier pose une question à régler avant tout résultat.'
      : 'Stopped: this file raises a question that has to be settled before any result.',
  ];
  for (const g of guards) {
    lines.push('', `  ${g.id}  ${guardText(g, lang)}`);
    if (g.rows.length > 0) lines.push(`       ${rowList(g.rows, lang, g.count)}`);
    const answers = answersFor(g);
    for (const a of answers)
      lines.push(`       --accept ${g.id}${a.answer ? `=${a.answer}` : ''}   ${a.does[lang]}`);
    if (answers.length === 0)
      lines.push(
        fr
          ? '       Corrigez ces cellules dans le fichier, ou lancez « lengthboard map FICHIER », modifiez les colonnes et ajoutez --map.'
          : '       Correct these cells in the file, or run "lengthboard map FILE", edit the columns and pass it with --map.',
      );
  }
  return `${lines.join('\n')}\n`;
}

/** Everything the reader changed, skipped or could not read. Shown before the rates, because it changes them. */
export function readerNotes(opened: Opened, lang: Lang): string[] {
  const fr = lang === 'fr';
  const colon = fr ? ' : ' : ': ';
  const out: string[] = [];
  for (const g of opened.guards) {
    if (g.level !== 'note') continue;
    out.push(`  ${guardText(g, lang)}${g.rows.length > 0 ? ` ${rowList(g.rows, lang, g.count)}` : ''}`);
    if (g.id === 'G14' || g.id === 'G19') {
      const own = opened.cells.filter((c) => (c.problem === 'unreadable') === (g.id === 'G19'));
      for (const c of own.slice(0, 5))
        out.push(`    ${fr ? 'ligne' : 'row'} ${c.row}${colon}${cellText(c, lang)}`);
    }
  }
  const byReason = new Map<ExclusionReason, number[]>();
  for (const ex of opened.excluded) {
    if (ex.reason === 'blank') continue;
    byReason.set(ex.reason, [...(byReason.get(ex.reason) ?? []), ex.row]);
  }
  for (const [reason, rows] of byReason)
    out.push(
      `  ${fmt(fr ? '{n} {n|ligne écartée|lignes écartées}' : '{n} {n|row|rows} left out', { n: rows.length })}${colon}${exclusionText({ reason }, lang)}. ${rowList(rows, lang)}`,
    );
  const gaps = opened.missing.filter((m) => m.missing > 0);
  if (gaps.length > 0)
    out.push(
      `  ${fr ? 'Valeurs manquantes' : 'Missing values'}${colon}${gaps
        .map((m) => {
          const name =
            m.field === 'sex'
              ? fr
                ? 'sexe'
                : 'sex'
              : cellFieldName(m.field === 'age' ? 'months' : m.field, lang);
          return m.missing === m.of
            ? `${name} ${fr ? 'absent du fichier' : 'not in this file'}`
            : `${name} ${m.missing} ${fr ? 'sur' : 'of'} ${m.of} (${fmtPct(m.percent, lang)})`;
        })
        .join(', ')}`,
    );
  return out;
}

/** What the referral reminder cannot know. */
export function reminderGaps(survey: Survey, scope: readonly Scored[], lang: Lang): string[] {
  const t = dicts[lang].tonight;
  const out: string[] = [];
  const inScope = new Set(scope.map((c) => c.row));
  const analysed = new Set(survey.scored.map((c) => c.row));
  const lost = survey.armNotRead.filter((row) => inScope.has(row) || !analysed.has(row));
  if (lost.length > 0) out.push(`${fmt(t.armLost, { n: lost.length })} ${rowList(lost, lang)}`);
  if (survey.opened.guards.some((g) => g.id === 'G20')) out.push(t.noOedema);
  return out;
}

const listWords = (digits: readonly number[], lang: Lang): string =>
  digits.length < 2
    ? digits.join('')
    : `${digits.slice(0, -1).join(', ')} ${lang === 'fr' ? 'et' : 'and'} ${digits.at(-1)}`;

function findingText(f: UnitFinding, own: readonly Scored[], evening: readonly Scored[] | null, lang: Lang) {
  const fr = lang === 'fr';
  if (f.test === 'flags')
    return fr
      ? `${Math.round(f.value)} enfants sur ${f.n} hors limites`
      : `${Math.round(f.value)} of ${f.n} children beyond the limits`;
  if (f.test === 'wide' || f.test === 'alike') {
    const sd = fmtNum(f.value, lang, 2);
    if (f.test === 'wide')
      return fr
        ? `poids pour la taille très dispersé (écart-type ${sd}, ${f.n} enfants)`
        : `weight-for-height is spread much wider than children usually are (SD ${sd}, ${f.n} children)`;
    return fr
      ? `mesures plus semblables que d'habitude (écart-type ${sd}, ${f.n} enfants)`
      : `children are more alike than children usually are (SD ${sd}, ${f.n} children)`;
  }
  const read = (list: readonly Scored[]) =>
    lastDigits(
      list.map((c) => (f.test === 'digitsHeight' ? c.cm : f.test === 'digitsWeight' ? c.kg : c.muacMm)),
      f.test === 'digitsMuac' ? 'whole' : 'tenth',
    );
  const what = {
    digitsHeight: fr ? 'tailles' : 'heights',
    digitsWeight: fr ? 'poids' : 'weights',
    digitsMuac: fr ? 'PB' : 'arm circumference',
  }[f.test];
  const d = read(own);
  if (!d) return what;
  const story = digitStory(d);
  const today = evening ? read(evening) : null;
  if (story.roundsTo0or5) {
    const tonightOnly = today
      ? fr
        ? ` (ce soir seulement : ${today.endIn0or5} sur ${today.n})`
        : ` (this evening alone: ${today.endIn0or5} of ${today.n})`
      : evening
        ? fr
          ? ' (personne mesuré ce soir)'
          : ' (nobody measured this evening)'
        : '';
    return fr
      ? `${what} : ${d.endIn0or5} sur ${d.n} finissent par 0 ou 5${tonightOnly}`
      : `${what}: ${d.endIn0or5} of ${d.n} end in 0 or 5${tonightOnly}`;
  }
  const digits = listWords(story.often, lang);
  const chance = Math.round(d.n / 5);
  return fr
    ? `${what} : ${story.often.length > 1 ? `les chiffres ${digits} reviennent` : `le chiffre ${digits} revient`} trop souvent (${d.endIn0or5} sur ${d.n} finissent par 0 ou 5, le hasard en donne environ ${chance})`
    : `${what}: ${story.often.length > 1 ? `last digits ${digits} come` : `last digit ${digits} comes`} too often (${d.endIn0or5} of ${d.n} end in 0 or 5, chance gives about ${chance})`;
}

/** Which units to look at first. "Nothing stands out" is only said about units that were judged. */
export function tonightLines(
  units: readonly UnitReport[],
  scope: readonly Scored[],
  by: 'team' | 'cluster',
  lang: Lang,
  until?: string,
): string[] {
  const t = dicts[lang].tonight;
  const fr = lang === 'fr';
  const one = by === 'team' ? (fr ? 'équipe' : 'team') : fr ? 'grappe' : 'cluster';
  if (units.length === 0)
    return [
      fr
        ? '  Aucune colonne équipe ou grappe : rien n’a été comparé.'
        : '  No team or cluster column was read, so nothing was compared.',
    ];
  const out: string[] = [];
  let maybe = 0;
  for (const u of units) {
    const own = scope.filter((c) => (by === 'cluster' ? clusterName(c) : c.team) === u.unit);
    const evening = until ? own.filter((c) => c.measured === until) : null;
    for (const f of u.findings) {
      if (f.level === 'maybe') maybe++;
      if (f.level === 'first')
        out.push(`  ${`${one} ${u.unit}`.padEnd(12)}${findingText(f, own, evening, lang)}`);
    }
  }
  const judged = units.filter((u) => !u.tooFew).length;
  if (out.length === 0 && judged > 0)
    out.push(
      fr
        ? `  Rien ne ressort : ${judged} ${one}${judged === 1 ? '' : 's'} examinée${judged === 1 ? '' : 's'} sur ${units.length}.`
        : `  Nothing stands out right now in the ${judged} of ${units.length} ${one}s that could be judged.`,
    );
  if (maybe > 0)
    out.push(
      fmt(
        fr
          ? '  {n} {n|autre signal peut|autres signaux peuvent} relever du hasard.'
          : '  {n} more {n|mark|marks} could be chance.',
        { n: maybe },
      ),
    );
  const few = units.filter((u) => u.tooFew);
  if (few.length > 0) {
    out.push(`  ${t.few}. ${fmt(t.fewWhy, { min: FEWEST_IN_UNIT })}`);
    for (const u of few) {
      const r = u.rounded;
      const said = r
        ? fmt(r.of === 'height' ? t.fewHeight : t.fewArm, {
            k: r.count,
            n: r.n,
            e: fmtNum(r.n / 5, lang, r.n < 10 ? 1 : 0),
          })
        : fmt(t.childrenCount, { n: u.n });
      out.push(`    ${`${one} ${u.unit}`.padEnd(12)}${said}`);
    }
  }
  return out;
}
