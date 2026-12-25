// SPDX-License-Identifier: GPL-3.0-or-later
/** Rows that were left out and values that count as missing, each with its row number and reason. */
import { type Opened, setAside } from '../../core/index.ts';
import { dicts, fmt, frenchSpaces, type Lang } from '../../i18n/index.ts';

const MOST_SHOWN = 100;

export function SetAsideList({ opened, lang }: { opened: Opened; lang: Lang }) {
  const t = dicts[lang];
  const all = setAside(opened, lang);
  const blank = opened.excluded.filter((e) => e.reason === 'blank').length;
  if (all.length === 0 && blank === 0) return null;
  const more = all.length - MOST_SHOWN;
  return (
    <div class="set-aside">
      <strong>{t.report.exclusions}</strong>
      <ul>
        {all.slice(0, MOST_SHOWN).map((x, i) => (
          <li key={i}>
            {t.slip.cols.row} {x.row}
            {lang === 'fr' ? '\u00a0:' : ':'} {lang === 'fr' ? frenchSpaces(x.text) : x.text}
          </li>
        ))}
        {more > 0 && (
          <li>
            {lang === 'fr' ? `… et ${more} de plus, dans le fichier « ` : `… and ${more} more, in the file “`}
            {t.report.csvFlagged}
            {lang === 'fr' ? ' »' : '”'}
          </li>
        )}
        {blank > 0 && <li>{fmt(t.report.blankRows, { n: blank })}</li>}
      </ul>
    </div>
  );
}
