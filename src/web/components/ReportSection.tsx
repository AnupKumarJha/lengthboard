// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Report preview, black-and-white A4 print layout, and CSV / JSON downloads (S12).
 */
import { useMemo, useState } from 'preact/hooks';
import {
  beyond,
  blindSpot,
  childrenToCsv,
  clusterName,
  findRate,
  flaggedRowsToCsv,
  LIMITED,
  referenceOf,
  type Survey,
  suspect,
  VERSION,
} from '../../core/index.ts';
import { guardText } from '../../i18n/guard-text.ts';
import { dicts, fmt, fmtInt, fmtNum, fmtPct, type Lang } from '../../i18n/index.ts';
import { SetAsideList } from './SetAsideList.tsx';

interface ReportSectionProps {
  survey: Survey;
  fileName: string;
  fingerprint: string;
  repairsLog: readonly string[];
  lang: Lang;
  /** Typed by the user, printed at the top of page 1, never stored. */
  title: string;
  onTitle: (title: string) => void;
  onBeforePrint: () => void;
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function ReportSection({
  survey,
  fileName,
  fingerprint,
  repairsLog,
  lang,
  title,
  onTitle,
  onBeforePrint,
}: ReportSectionProps) {
  const t = dicts[lang];
  const [includeTeams, setIncludeTeams] = useState(false);
  const [includeRows, setIncludeRows] = useState(true);
  const [includeLinear, setIncludeLinear] = useState(false);

  const bs = blindSpot(survey.limits.survey);
  const wSurvey = findRate(survey.rates, 'wasting', 'all', 'survey');
  const wFixed = findRate(survey.rates, 'wasting', 'all', 'fixed');
  const sFixed = findRate(survey.rates, 'wasting', 'severe', 'fixed');

  const summary = (e: typeof wSurvey) =>
    !e ? '—' : e.n < 30 ? fmt(t.rates.countsOnly, { cases: e.cases, n: e.n }) : fmtPct(100 * e.rate, lang);
  const rule =
    survey.table === 'age'
      ? lang === 'fr'
        ? 'âge'
        : 'age'
      : survey.table === 'recorded'
        ? lang === 'fr'
          ? 'position'
          : 'position'
        : `${String(survey.table)} cm`;
  const flaggedList = useMemo(() => {
    const ref = referenceOf(survey.scored);
    return survey.scored
      .map((c) => {
        const bf = LIMITED.filter((i) => beyond(c.z[i], i, survey.limits.fixed));
        const bsv = LIMITED.filter((i) => beyond(c.z[i], i, survey.limits.survey));
        if (bf.length === 0 && bsv.length === 0) return null;
        return {
          c,
          bf,
          bsv,
          sus: ref ? suspect(c.z, ref) : 'unclear',
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [survey]);

  const stem = fileName.replace(/\.[^.]+$/, '') || 'survey';

  return (
    <section id="report" class="board-section">
      <h2>{t.report.title}</h2>

      <div
        class="no-print"
        style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxWidth: '640px' }}
      >
        <div>
          <label
            for="report-title-input"
            style={{ display: 'block', fontSize: '15px', fontWeight: 600, marginBlockEnd: '4px' }}
          >
            {t.report.surveyName}
          </label>
          <input
            id="report-title-input"
            type="text"
            style={{ width: '100%' }}
            placeholder={t.report.surveyNamePlaceholder}
            value={title}
            onInput={(e) => onTitle((e.currentTarget as HTMLInputElement).value)}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          <label class="check-opt">
            <input
              type="checkbox"
              checked={includeRows}
              onChange={(e) => setIncludeRows((e.currentTarget as HTMLInputElement).checked)}
            />
            <span>{t.report.includeRows}</span>
          </label>
          <label class="check-opt">
            <input
              type="checkbox"
              checked={includeTeams}
              onChange={(e) => setIncludeTeams((e.currentTarget as HTMLInputElement).checked)}
            />
            <span>{t.report.includeTeams}</span>
          </label>
          <label class="check-opt">
            <input
              type="checkbox"
              checked={includeLinear}
              onChange={(e) => setIncludeLinear((e.currentTarget as HTMLInputElement).checked)}
            />
            <span>{t.report.includeLinear}</span>
          </label>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBlock: '8px 18px' }}>
          <button
            type="button"
            class="btn"
            onClick={() => {
              onBeforePrint();
              window.print();
            }}
          >
            {t.report.printBtn}
          </button>
          <button
            type="button"
            class="btn btn-secondary"
            onClick={() =>
              downloadFile(`${stem}-zscores.csv`, childrenToCsv(survey, lang), 'text/csv;charset=utf-8')
            }
          >
            {t.report.csvChildren}
          </button>
          <button
            type="button"
            class="btn btn-secondary"
            onClick={() =>
              downloadFile(`${stem}-flagged.csv`, flaggedRowsToCsv(survey, lang), 'text/csv;charset=utf-8')
            }
          >
            {t.report.csvFlagged}
          </button>
          <button
            type="button"
            class="btn btn-secondary"
            onClick={() =>
              downloadFile(
                `${stem}-results.json`,
                JSON.stringify({ version: VERSION, fileName, fingerprint, survey }, null, 2),
                'application/json;charset=utf-8',
              )
            }
          >
            {t.report.jsonAll}
          </button>
        </div>
      </div>

      {/* Live A4 report preview & print target */}
      <article class="report-sheet">
        <header style={{ marginBlockEnd: '14px' }}>
          <h3 style={{ margin: '0 0 4px', fontSize: '24px' }}>{title || fileName}</h3>
          <p style={{ margin: 0, fontSize: '14px', color: 'var(--ink-2)' }} class="num">
            {fmtInt(survey.opened.rowsRead, lang)} {lang === 'fr' ? 'lignes' : 'rows'} ·{' '}
            {fmtInt(survey.scored.length, lang)} {lang === 'fr' ? 'enfants' : 'children'} · Lengthboard{' '}
            {VERSION} · {t.rates.tableLine}
            {lang === 'fr' ? '\u00a0:' : ':'} {rule}
          </p>
        </header>

        <p style={{ fontSize: '15px', marginBlock: '8px' }}>
          <strong>
            {t.rates.wasting}, {t.rates.acronyms.all}
            {lang === 'fr' ? '\u00a0:' : ':'}
          </strong>{' '}
          {summary(wSurvey)} ({t.rates.surveyRule}) · {summary(wFixed)} ({t.rates.fixedRule})
        </p>

        {bs.severeImpossible && survey.limits.survey.low.whz !== undefined && sFixed && (
          <p class="notice-bar">
            <strong>
              !{' '}
              {fmt(t.rates.blind, {
                low: fmtNum(survey.limits.survey.low.whz, lang, 2),
                n: sFixed.cases,
                p: sFixed.n >= 30 ? ` (${summary(sFixed)})` : '',
              })}
            </strong>
          </p>
        )}

        <SetAsideList opened={survey.opened} lang={lang} />

        <p>
          {lang === 'fr'
            ? '6 à 59 mois. Si l’âge manque, taille de 65 à 110 cm.'
            : 'Ages 6–59 months. If age is unknown, height must be 65–110 cm.'}
        </p>
        {survey.opened.guards.length > 0 && (
          <details open>
            <summary>{t.mapping.notesTitle}</summary>
            <ul>
              {survey.opened.guards.map((g, i) => (
                <li key={i}>{guardText(g, lang)}</li>
              ))}
            </ul>
          </details>
        )}
        {repairsLog.length > 0 && (
          <div style={{ fontSize: '14px', color: 'var(--ink-2)', marginBlock: '8px' }}>
            <strong>{t.report.repairs}</strong>
            <ul style={{ margin: '4px 0', paddingInlineStart: '20px' }}>
              {repairsLog.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
        )}

        {includeLinear && wSurvey?.linear && wSurvey.n >= 30 && (
          <p style={{ fontSize: '14px', color: 'var(--ink-2)' }} class="num">
            {lang === 'fr'
              ? 'Intervalle linéaire à 95 % (émaciation, limites de l’enquête)'
              : 'Linear 95% range (wasting, survey limits)'}{' '}
            {fmtPct(wSurvey.linear[0] * 100, lang)} {lang === 'fr' ? 'à' : 'to'}{' '}
            {fmtPct(wSurvey.linear[1] * 100, lang)}
          </p>
        )}

        {includeTeams && survey.teams.length > 0 && (
          <div style={{ marginBlockStart: '12px' }}>
            <h4>{t.tonight.title}</h4>
            <ul style={{ fontSize: '14px', paddingInlineStart: '20px' }}>
              {survey.teams.map((u) => (
                <li key={u.unit}>
                  {fmt(t.tonight.teamUnit, { u: u.unit })} (n={u.n}){lang === 'fr' ? '\u00a0:' : ':'}{' '}
                  {u.tooFew
                    ? t.tonight.few
                    : u.findings
                        .filter((f) => f.level !== 'quiet')
                        .map((f) =>
                          [
                            t.tonight[f.level],
                            f.test === 'flags'
                              ? t.checks.items.flagged.name
                              : f.test === 'wide' || f.test === 'alike'
                                ? t.checks.items.spread.name
                                : t.checks.items[f.test].name,
                          ].join(' — '),
                        )
                        .join(', ') || t.tonight.quiet}
                </li>
              ))}
            </ul>
          </div>
        )}

        {includeRows && flaggedList.length > 0 && (
          <div style={{ marginBlockStart: '14px' }}>
            <h4>
              {lang === 'fr' ? 'Lignes hors limites (tous indices)' : 'Rows beyond limits (all indices)'} (
              {flaggedList.length})
            </h4>
            <div
              class="table-scroll"
              // biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable table must be keyboard-focusable
              tabIndex={0}
            >
              <table class="data-table print-table">
                <thead>
                  <tr>
                    <th>{t.slip.cols.row}</th>
                    <th>{t.slip.cols.cluster}</th>
                    <th>{t.index.whz}</th>
                    <th>{t.index.haz}</th>
                    <th>{t.index.waz}</th>
                    <th>{t.slip.cols.suspect}</th>
                  </tr>
                </thead>
                <tbody>
                  {flaggedList.map(({ c, sus }) => (
                    <tr key={c.row}>
                      <td class="num">{c.row}</td>
                      <td class="num">{clusterName(c) ?? '—'}</td>
                      <td class="num">{c.z.whz !== null ? fmtNum(c.z.whz, lang, 2) : '—'}</td>
                      <td class="num">{c.z.haz !== null ? fmtNum(c.z.haz, lang, 2) : '—'}</td>
                      <td class="num">{c.z.waz !== null ? fmtNum(c.z.waz, lang, 2) : '—'}</td>
                      <td>{t.slip.suspects[sus]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <p class="print-only">
          {lang === 'fr' ? 'Sources et méthode' : 'Sources and method'} · WHO Child Growth Standards (2006) ·
          SMART Plausibility Check (2015), p. 6 · WHO Anthro Survey Analyser, pp. 63–64 ·
          lengthboard.vercel.app/method
        </p>
        <footer style={{ marginBlockStart: '16px', fontSize: '13px', color: 'var(--ink-2)' }}>
          <p style={{ margin: '4px 0', wordBreak: 'break-all' }} class="num">
            {t.report.fingerprint}
            {lang === 'fr' ? '\u00a0:' : ':'} {fingerprint}
          </p>
          <p style={{ margin: '4px 0' }}>{t.report.notForClinic}</p>
          <p style={{ margin: '4px 0' }}>{t.footer.independent}</p>
        </footer>
      </article>
    </section>
  );
}
