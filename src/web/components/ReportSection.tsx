// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Report preview, black-and-white A4 print layout, and CSV / JSON downloads (S12).
 */
import { useMemo, useState } from 'preact/hooks';
import {
  beyond,
  blindSpot,
  childrenToCsv,
  findRate,
  flaggedRowsToCsv,
  LIMITED,
  referenceOf,
  type Survey,
  suspect,
  VERSION,
} from '../../core/index.ts';
import { dicts, fmt, fmtInt, fmtNum, type Lang } from '../i18n/index.ts';

interface ReportSectionProps {
  survey: Survey;
  fileName: string;
  fingerprint: string;
  repairsLog: readonly string[];
  lang: Lang;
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
  onBeforePrint,
}: ReportSectionProps) {
  const t = dicts[lang];
  const [title, setTitle] = useState('');
  const [includeTeams, setIncludeTeams] = useState(false);
  const [includeRows, setIncludeRows] = useState(true);
  const [includeLinear, setIncludeLinear] = useState(false);

  const bs = blindSpot(survey.limits.survey);
  const wSurvey = findRate(survey.rates, 'wasting', 'all', 'survey');
  const wFixed = findRate(survey.rates, 'wasting', 'all', 'fixed');
  const sFixed = findRate(survey.rates, 'wasting', 'severe', 'fixed');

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
            onInput={(e) => setTitle((e.currentTarget as HTMLInputElement).value)}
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
      <article style={{ border: '1.5px solid var(--hair)', padding: '20px', background: 'var(--paper)' }}>
        <header style={{ marginBlockEnd: '14px' }}>
          <h3 style={{ margin: '0 0 4px', fontSize: '24px' }}>{title || fileName}</h3>
          <p style={{ margin: 0, fontSize: '14px', color: 'var(--ink-2)' }} class="num">
            {fmtInt(survey.opened.rowsRead, lang)} rows · {fmtInt(survey.scored.length, lang)} children ·
            Lengthboard {VERSION} · {t.rates.tableLine}: {String(survey.table)}
          </p>
        </header>

        <p style={{ fontSize: '15px', marginBlock: '8px' }}>
          <strong>{t.rates.wasting}:</strong>{' '}
          {wSurvey ? `${fmtNum(wSurvey.rate * 100, lang, 1)}% (${t.rates.surveyRule})` : '—'} ·{' '}
          {wFixed ? `${fmtNum(wFixed.rate * 100, lang, 1)}% (${t.rates.fixedRule})` : '—'}
        </p>

        {bs.severeImpossible && survey.limits.survey.low.whz !== undefined && sFixed && (
          <p class="notice-bar">
            <strong>
              !{' '}
              {fmt(t.rates.blind, {
                low: fmtNum(survey.limits.survey.low.whz, lang, 2),
                n: sFixed.cases,
                p: fmtNum(sFixed.rate * 100, lang, 1),
              })}
            </strong>
          </p>
        )}

        {survey.opened.excluded.length > 0 && (
          <p style={{ fontSize: '14px', color: 'var(--ink-2)' }}>
            <strong>{t.report.exclusions}:</strong> {survey.opened.excluded.length}
          </p>
        )}

        {repairsLog.length > 0 && (
          <div style={{ fontSize: '14px', color: 'var(--ink-2)', marginBlock: '8px' }}>
            <strong>{t.report.repairs}:</strong>
            <ul style={{ margin: '4px 0', paddingInlineStart: '20px' }}>
              {repairsLog.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
        )}

        {includeLinear && wSurvey?.linear && (
          <p style={{ fontSize: '14px', color: 'var(--ink-2)' }} class="num">
            Linear 95% range (wasting, survey limits): {fmtNum(wSurvey.linear[0] * 100, lang, 1)}% to{' '}
            {fmtNum(wSurvey.linear[1] * 100, lang, 1)}%
          </p>
        )}

        {includeTeams && survey.teams.length > 0 && (
          <div style={{ marginBlockStart: '12px' }}>
            <h4>{t.tonight.title}</h4>
            <ul style={{ fontSize: '14px', paddingInlineStart: '20px' }}>
              {survey.teams.map((u) => (
                <li key={u.unit}>
                  {fmt(t.tonight.teamUnit, { u: u.unit })} (n={u.n}):{' '}
                  {u.findings
                    .filter((f) => f.level !== 'quiet')
                    .map((f) => `${f.test} [${f.level}]`)
                    .join(', ') || t.tonight.quiet}
                </li>
              ))}
            </ul>
          </div>
        )}

        {includeRows && flaggedList.length > 0 && (
          <div style={{ marginBlockStart: '14px' }}>
            <h4>
              {t.checks.items.flagged.name} ({flaggedList.length})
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
                    <th>WHZ</th>
                    <th>HAZ</th>
                    <th>WAZ</th>
                    <th>{t.slip.cols.suspect}</th>
                  </tr>
                </thead>
                <tbody>
                  {flaggedList.slice(0, 60).map(({ c, sus }) => (
                    <tr key={c.row}>
                      <td class="num">{c.row}</td>
                      <td class="num">{c.cluster ?? '—'}</td>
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

        <footer style={{ marginBlockStart: '16px', fontSize: '13px', color: 'var(--ink-2)' }}>
          <p style={{ margin: '4px 0', wordBreak: 'break-all' }} class="num">
            {t.report.fingerprint}: {fingerprint}
          </p>
          <p style={{ margin: '4px 0' }}>{t.report.notForClinic}</p>
          <p style={{ margin: '4px 0' }}>{t.footer.independent}</p>
        </footer>
      </article>
    </section>
  );
}
