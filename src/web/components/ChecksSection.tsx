// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Data quality checks (S10): SMART ten checks with points side-by-side with
 * the WHO/UNICEF seven-item view without points.
 */
import { useState } from 'preact/hooks';
import {
  beyond,
  type CheckResult,
  casesPerCluster,
  expectedAges,
  lastDigits,
  moments,
  rateFromSpread,
  type Survey,
  within,
} from '../../core/index.ts';
import { dicts, fmt, fmtInt, fmtNum, fmtPct, type Lang } from '../../i18n/index.ts';
import { BandScale } from './BandScale.tsx';

interface ChecksSectionProps {
  survey: Survey;
  lang: Lang;
}

export function ChecksSection({ survey, lang }: ChecksSectionProps) {
  const t = dicts[lang];
  const [tab, setTab] = useState<'points' | 'plain'>('points');
  const [openKeys, setOpenKeys] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const r of survey.checks.results) {
      if ((r.points ?? 0) > 0) init[r.key] = true;
    }
    return init;
  });

  const colon = lang === 'fr' ? '\u00a0:' : ':';
  const toggle = (k: string) => setOpenKeys((prev) => ({ ...prev, [k]: !prev[k] }));

  const formatValue = (r: CheckResult): string => {
    if (r.notRun) return `${t.checks.notRun} (${t.checks.notRunReasons[r.notRun]})`;
    if (r.key === 'flagged' && r.value !== null) return fmtPct(r.value, lang);
    if ((r.key === 'sexRatio' || r.key === 'ageRatio') && r.counts) {
      return `${r.counts[0]} : ${r.counts[1]} (p ${r.p !== null ? fmtNum(r.p, lang, 3) : '—'})`;
    }
    if (r.key.startsWith('digits') && r.value !== null) return `${Math.round(r.value)}`;
    if (r.key === 'clumping' && r.p !== null) return `p ${fmtNum(r.p, lang, 3)}`;
    return r.value !== null ? fmtNum(r.value, lang, 2) : '—';
  };

  const renderCheckVisual = (r: CheckResult) => {
    if (r.notRun) return null;
    if (r.key === 'digitsWeight' || r.key === 'digitsHeight' || r.key === 'digitsMuac') {
      const vals = survey.scored.map((c) =>
        r.key === 'digitsWeight' ? c.kg : r.key === 'digitsHeight' ? c.cm : c.muacMm,
      );
      const d = lastDigits(vals, r.key === 'digitsMuac' ? 'whole' : 'tenth');
      if (!d) return null;
      const max = Math.max(1, ...d.counts);
      return (
        <svg
          viewBox="0 0 260 62"
          style={{ width: '100%', maxWidth: '280px', display: 'block' }}
          aria-hidden="true"
        >
          {d.counts.map((c, digit) => {
            const h = (c / max) * 38;
            const x = 6 + digit * 25;
            return (
              <g key={digit}>
                <rect
                  x={x}
                  y={44 - h}
                  width={16}
                  height={Math.max(1, h)}
                  fill={digit === 0 || digit === 5 ? 'var(--ink)' : 'var(--control)'}
                />
                <text x={x + 8} y={58} text-anchor="middle" font-size={11} fill="var(--ink-2)" class="num">
                  {digit}
                </text>
              </g>
            );
          })}
        </svg>
      );
    }
    if (r.key === 'ageRatio') {
      const exp = expectedAges(r.n);
      const obs = [
        survey.scored.filter((c) => c.ageDays !== null && c.months !== null && c.months >= 6 && c.months < 18)
          .length,
        survey.scored.filter(
          (c) => c.ageDays !== null && c.months !== null && c.months >= 18 && c.months < 30,
        ).length,
        survey.scored.filter(
          (c) => c.ageDays !== null && c.months !== null && c.months >= 30 && c.months < 42,
        ).length,
        survey.scored.filter(
          (c) => c.ageDays !== null && c.months !== null && c.months >= 42 && c.months < 54,
        ).length,
        survey.scored.filter(
          (c) => c.ageDays !== null && c.months !== null && c.months >= 54 && c.months < 60,
        ).length,
      ];
      const max = Math.max(1, ...obs, ...exp.map((e) => e.expected));
      return (
        <svg
          viewBox="0 0 280 96"
          style={{ width: '100%', maxWidth: '300px', display: 'block' }}
          aria-hidden="true"
        >
          {exp.map((e, i) => {
            const y = 8 + i * 17;
            const ow = ((obs[i] ?? 0) / max) * 190;
            const ex = 64 + (e.expected / max) * 190;
            return (
              <g key={e.band}>
                <text x={0} y={y + 10} font-size={12} fill="var(--ink-2)" class="num">
                  {e.band}
                </text>
                <rect x={64} y={y + 1} width={ow} height={10} fill="var(--ink)" />
                <circle
                  cx={ex}
                  cy={y + 6}
                  r={4}
                  fill="var(--paper)"
                  stroke="var(--wood-dark)"
                  stroke-width={1.6}
                />
              </g>
            );
          })}
        </svg>
      );
    }
    if (r.key === 'clumping') {
      const map = casesPerCluster(survey.scored.filter((c) => !beyond(c.z.whz, 'whz', survey.limits.survey)));
      const entries = [...map.entries()].slice(0, 40);
      const max = Math.max(1, ...entries.map(([, v]) => v));
      return (
        <svg
          viewBox="0 0 280 54"
          style={{ width: '100%', maxWidth: '300px', display: 'block' }}
          aria-hidden="true"
        >
          {entries.map(([cl, cnt], i) => {
            const w = Math.max(3, Math.floor(260 / Math.max(1, entries.length)) - 1);
            const h = (cnt / max) * 40;
            return (
              <rect
                key={cl}
                x={8 + i * (w + 1)}
                y={46 - h}
                width={w}
                height={Math.max(1, h)}
                fill="var(--ink)"
              />
            );
          })}
        </svg>
      );
    }
    return null;
  };

  const sdResult = survey.checks.results.find((r) => r.key === 'spread');
  const whzMoments = moments(within(survey.scored, 'whz', survey.limits.survey));
  const showSd1 =
    sdResult?.value !== null && sdResult?.value !== undefined && sdResult.value >= 1.2 && whzMoments;

  const bandRange =
    survey.checks.band === 'excellent'
      ? '0–9'
      : survey.checks.band === 'good'
        ? '10–14'
        : survey.checks.band === 'acceptable'
          ? '15–24'
          : '25+';

  return (
    <section id="checks" class="board-section">
      <h2>{t.checks.title}</h2>

      <div class="notice-bar">
        <strong>{t.checks.disputedTitle}</strong>
        <span>{t.checks.disputedBody}</span>
      </div>

      {/* Mobile switch (hidden on >=1000px where both columns show side by side) */}
      <div class="no-print checks-mobile-switch">
        <fieldset class="btn-seg">
          <legend class="sr-only">{t.checks.title}</legend>
          <button type="button" aria-pressed={tab === 'points'} onClick={() => setTab('points')}>
            {t.checks.withPoints}
          </button>
          <button type="button" aria-pressed={tab === 'plain'} onClick={() => setTab('plain')}>
            {t.checks.withoutPoints}
          </button>
        </fieldset>
      </div>

      <div class="checks-columns dual">
        {/* Column 1: Ten checks with points */}
        <div class={tab === 'plain' ? 'checks-col-hidden' : undefined}>
          <h3>{t.checks.withPoints}</h3>
          <p class="check-meta scale-note">{t.checks.scaleNote}</p>
          <div class="edge-list">
            {survey.checks.results.map((r, i) => {
              const copy = t.checks.items[r.key];
              const isOpen = Boolean(openKeys[r.key]);
              const valForRuler =
                r.key === 'sexRatio' || r.key === 'ageRatio' || r.key === 'clumping' ? r.p : r.value;
              return (
                <div key={r.key} class="edge-row">
                  <div class="edge-left">
                    <div>{i + 1}</div>
                    <div style={{ fontSize: '13px', color: 'var(--ink-2)', fontWeight: 400 }}>
                      {r.points !== null ? fmt(t.checks.pointsLabel, { p: r.points }) : '—'}
                    </div>
                  </div>
                  <div class="edge-right">
                    <button
                      type="button"
                      class="check-toggle-btn"
                      aria-expanded={isOpen}
                      onClick={() => toggle(r.key)}
                    >
                      <strong>{copy.name}</strong>
                      <span class="num" style={{ color: 'var(--ink-2)' }}>
                        {formatValue(r)}
                      </span>
                    </button>
                    {valForRuler !== null && r.points !== null && (
                      <BandScale check={r.key} value={valForRuler} points={r.points} lang={lang} />
                    )}
                    {isOpen && (
                      <div style={{ paddingBlock: '4px 8px' }}>
                        {renderCheckVisual(r)}
                        <p class="check-meta">
                          <strong>
                            {t.checks.usualCause}
                            {colon}
                          </strong>{' '}
                          {copy.cause}
                        </p>
                        <p class="check-meta">
                          <strong>
                            {t.checks.checkNext}
                            {colon}
                          </strong>{' '}
                          {copy.next}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ marginBlockStart: '16px', fontWeight: 600 }}>
            {survey.checks.total !== null && survey.checks.band ? (
              <p>
                {fmt(t.checks.totalLine, {
                  total: survey.checks.total,
                  ran: survey.checks.ran,
                  range: bandRange,
                  band: t.checks.bands[survey.checks.band],
                })}
              </p>
            ) : (
              <p>{fmt(t.checks.tooFewTotal, { n: fmtInt(survey.checks.children, lang) })}</p>
            )}
            {showSd1 && (
              <p style={{ color: 'var(--ink-2)', fontWeight: 400 }}>
                {fmt(t.checks.sdOver12, {
                  p: fmtNum(rateFromSpread(whzMoments.mean, 1, -2) * 100, lang, 1),
                })}
              </p>
            )}
          </div>
        </div>

        {/* Column 2: WHO/UNICEF working group 7 views without points */}
        <div class={tab === 'points' ? 'checks-col-hidden' : undefined}>
          <h3>{t.checks.withoutPoints}</h3>
          <div class="edge-list">
            <div class="edge-row">
              <div class="edge-left">1</div>
              <div class="edge-right">
                <strong>{t.checks.plain.completeness}</strong>
                <div class="check-meta num">
                  {survey.plain.missing
                    .map(
                      (m) =>
                        `${t.mapping.fields[m.field === 'age' ? 'months' : m.field]}${colon} ${fmtPct(m.percent, lang)}`,
                    )
                    .join(' · ')}
                </div>
              </div>
            </div>

            <div class="edge-row">
              <div class="edge-left">2</div>
              <div class="edge-right">
                <strong>{t.checks.plain.sexRatio}</strong>
                <div class="check-meta num">
                  {survey.plain.boys} : {survey.plain.girls} (
                  {survey.plain.girls > 0 ? fmtNum(survey.plain.boys / survey.plain.girls, lang, 2) : '—'})
                </div>
                <div class="check-meta">{t.checks.plain.noteSex}</div>
              </div>
            </div>

            <div class="edge-row">
              <div class="edge-left">3</div>
              <div class="edge-right">
                <strong>{t.checks.plain.ages}</strong>
                <div class="check-meta num">
                  {survey.plain.ages
                    .map((a) => `${a.band}${lang === 'fr' ? ' mois' : 'm'}${colon} ${a.n}`)
                    .join(' · ')}
                </div>
              </div>
            </div>

            <div class="edge-row">
              <div class="edge-left">4</div>
              <div class="edge-right">
                <strong>{t.checks.plain.digits}</strong>
                <div class="check-meta num">
                  kg{colon} {survey.plain.digits.kg ? fmtNum(survey.plain.digits.kg.score, lang, 1) : '—'} ·
                  cm{colon} {survey.plain.digits.cm ? fmtNum(survey.plain.digits.cm.score, lang, 1) : '—'} ·{' '}
                  {lang === 'fr' ? 'PB' : 'MUAC'}
                  {colon} {survey.plain.digits.muac ? fmtNum(survey.plain.digits.muac.score, lang, 1) : '—'}
                </div>
              </div>
            </div>

            <div class="edge-row">
              <div class="edge-left">5</div>
              <div class="edge-right">
                <strong>{t.checks.plain.impossible}</strong>
                <div class="check-meta num">
                  {t.index.haz}
                  {colon}{' '}
                  {survey.plain.impossible.haz !== null ? fmtPct(survey.plain.impossible.haz, lang) : '—'} ·{' '}
                  {t.index.waz}
                  {colon}{' '}
                  {survey.plain.impossible.waz !== null ? fmtPct(survey.plain.impossible.waz, lang) : '—'} ·{' '}
                  {t.index.whz}
                  {colon}{' '}
                  {survey.plain.impossible.whz !== null ? fmtPct(survey.plain.impossible.whz, lang) : '—'} ·{' '}
                  {lang === 'fr' ? 'au moins un' : 'any'}
                  {colon}{' '}
                  {survey.plain.impossible.any !== null ? fmtPct(survey.plain.impossible.any, lang) : '—'}
                </div>
              </div>
            </div>

            <div class="edge-row">
              <div class="edge-left">6</div>
              <div class="edge-right">
                <strong>{t.checks.plain.spread}</strong>
                <div class="check-meta num">
                  {t.index.haz}
                  {colon} {survey.plain.spread.haz ? fmtNum(survey.plain.spread.haz.sd, lang, 2) : '—'} ·{' '}
                  {t.index.waz}
                  {colon} {survey.plain.spread.waz ? fmtNum(survey.plain.spread.waz.sd, lang, 2) : '—'} ·{' '}
                  {t.index.whz}
                  {colon} {survey.plain.spread.whz ? fmtNum(survey.plain.spread.whz.sd, lang, 2) : '—'}
                </div>
                <div class="check-meta">{t.checks.plain.noteSpread}</div>
              </div>
            </div>

            <div class="edge-row">
              <div class="edge-left">7</div>
              <div class="edge-right">
                <strong>{t.checks.plain.shape}</strong>
                <div class="check-meta num">
                  {(['haz', 'waz', 'whz'] as const)
                    .map((k) => {
                      const m = survey.plain.spread[k];
                      return m
                        ? `${t.index[k]} ${lang === 'fr' ? 'asymétrie' : 'skew'} ${fmtNum(m.skew, lang, 2)}, ${lang === 'fr' ? 'aplatissement' : 'kurtosis'} ${fmtNum(m.excessKurtosis + 3, lang, 2)}`
                        : `${t.index[k]} —`;
                    })
                    .join(' · ')}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
