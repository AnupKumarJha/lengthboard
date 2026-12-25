// SPDX-License-Identifier: GPL-3.0-or-later
import { beyond, digitStory, type Limits, lastDigits, type Scored, type UnitFinding } from '../core/index.ts';
import { dicts, fmt, fmtDate, type Lang } from '../i18n/index.ts';

/** The readings a digit test looked at. */
export const readDigits = (f: UnitFinding, children: readonly Scored[]) =>
  lastDigits(
    children.map((c) => (f.test === 'digitsHeight' ? c.cm : f.test === 'digitsWeight' ? c.kg : c.muacMm)),
    f.test === 'digitsMuac' ? 'whole' : 'tenth',
  );

interface Evening {
  by: 'team' | 'cluster';
  /** The first day of the survey and the evening chosen on the slider, both as yyyy-mm-dd. */
  firstDay: string;
  chosen: string;
  /** The limits that the mark itself used. */
  limits: Limits;
  lang: Lang;
}

/**
 * The chosen evening on its own, for one marked team or cluster. The mark counts every day so far, and would
 * otherwise hide that a team has improved. `null` when there is nothing to add.
 *
 * The line names two days, so the sentence about a day without children prints its date: "that day" would be
 * read as the first day, on which the team may well have worked.
 */
export function describeEvening(f: UnitFinding, own: readonly Scored[], e: Evening) {
  if (e.chosen === e.firstDay) return null;
  const t = dicts[e.lang].tonight;
  const since = fmt(t.since, { d: fmtDate(e.firstDay, e.lang) });
  const evening = own.filter((c) => c.measured === e.chosen);
  if (evening.length === 0) {
    const copy = e.by === 'team' ? t.eveningNoneTeam : t.eveningNoneCluster;
    return { since, text: fmt(copy, { d: fmtDate(e.chosen, e.lang) }), nobody: true };
  }
  if (f.test === 'flags') {
    const known = evening.filter((c) => c.z.whz !== null);
    const out = known.filter((c) => beyond(c.z.whz, 'whz', e.limits)).length;
    return { since, text: fmt(t.eveningFlags, { k: out, n: known.length }), nobody: false };
  }
  if (f.test === 'wide' || f.test === 'alike')
    return { since, text: fmt(t.eveningN, { n: evening.length }), nobody: false };
  const all = readDigits(f, own);
  const d = readDigits(f, evening);
  if (!all || !d || !digitStory(all).roundsTo0or5) return null;
  const said = fmt(t.evening05, { k: d.endIn0or5, n: d.n });
  return { since, text: d.endIn0or5 <= d.n / 5 ? `${said} ${t.eveningBetter}` : said, nobody: false };
}
