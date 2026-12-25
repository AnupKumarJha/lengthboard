// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Data quality checks (S10): SMART ten checks with points side-by-side with
 * the WHO/UNICEF seven-item view without points.
 */
import { useState } from 'preact/hooks';
import {
  beyond,
  type CheckKey,
  type CheckResult,
  casesPerCluster,
  expectedAges,
  lastDigits,
  moments,
  rateFromSpread,
  type Survey,
  within,
} from '../../core/index.ts';
import { dicts, fmt, fmtInt, fmtNum, type Lang } from '../../i18n/index.ts';

interface ChecksSectionProps {
  survey: Survey;
  lang: Lang;
}

function FlatLimitRuler({
  value,
  marks,
  min,
  max,
}: {
  value: number;
  marks: number[];
  min: number;
  max: number;
}) {
  const xOf = (v: number) => 8 + ((Math.max(min, Math.min(max, v)) - min) / (max - min)) * 244;
  return (
    <svg
      viewBox="0 0 260 28"
      style={{ display: 'block', width: '100%', maxWidth: '280px', height: 'auto', marginBlock: '4px' }}
      aria-hidden="true"
    >
      <rect x={8} y={10} width={244} height={8} fill="var(--panel)" />
      {marks.map((m) => (
        <line key={m} x1={xOf(m)} x2={xOf(m)} y1={4} y2={24} stroke="var(--control)" stroke-width={1.5} />
      ))}
      <line x1={xOf(value)} x2={xOf(value)} y1={2} y2={26} stroke="var(--ink)" stroke-width={3} />
    </svg>
  );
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

  const toggle = (k: string) => setOpenKeys((prev) => ({ ...prev, [k]: !prev[k] }));

  const formatValue = (r: CheckResult): string => {
    if (r.notRun) return `${t.checks.notRun} (${t.checks.notRunReasons[r.notRun]})`;
    if (r.key === 'flagged' && r.value !== null) return `${fmtNum(r.value, lang, 1)}%`;
    if ((r.key === 'sexRatio' || r.key === 'ageRatio') && r.counts) {
      return `${r.counts[0]} : ${r.counts[1]} (p ${r.p !== null ? fmtNum(r.p, lang, 3) : '—'})`;
    }
    if (r.key.startsWith('digits') && r.value !== null) return `${Math.round(r.value)}`;
    if (r.key === 'clumping' && r.p !== null) return `p ${fmtNum(r.p, lang, 3)}`;
    return r.value !== null ? fmtNum(r.value, lang, 2) : '—';
  };

  const limitMarks = (k: CheckKey): { min: number; max: number; marks: number[] } => {
    if (k === 'flagged') return { min: 0, max: 12, marks: [2.5, 5, 7.5] };
    if (k.startsWith('digits')) return { min: 0, max: 30, marks: [7, 12, 20] };
    if (k === 'spread') return { min: 0.7, max: 1.4, marks: [0.8, 0.85, 0.9, 1.1, 1.15, 1.2] };
    if (k === 'skew' || k === 'kurtosis')
      return { min: -1, max: 1, marks: [-0.6, -0.4, -0.2, 0.2, 0.4, 0.6] };
    return { min: 0, max: 1, marks: [0.001, 0.05, 0.1] };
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
          <div class="edge-list">
            {survey.checks.results.map((r, i) => {
              const copy = t.checks.items[r.key];
              const isOpen = Boolean(openKeys[r.key]);
              const lim = limitMarks(r.key);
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
                    {valForRuler !== null && (
                      <FlatLimitRuler value={valForRuler} marks={lim.marks} min={lim.min} max={lim.max} />
                    )}
                    {isOpen && (
                      <div style={{ paddingBlock: '4px 8px' }}>
                        {renderCheckVisual(r)}
                        <p class="check-meta">
                          <strong>{t.checks.usualCause}:</strong> {copy.cause}
                        </p>
                        <p class="check-meta">
                          <strong>{t.checks.checkNext}:</strong> {copy.next}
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
                        `${t.mapping.fields[m.field === 'age' ? 'months' : m.field]}: ${fmtNum(m.percent, lang, 1)}%`,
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
                  {survey.plain.ages.map((a) => `${a.band}m: ${a.n}`).join(' · ')}
                </div>
              </div>
            </div>

            <div class="edge-row">
              <div class="edge-left">4</div>
              <div class="edge-right">
                <strong>{t.checks.plain.digits}</strong>
                <div class="check-meta num">
                  kg: {survey.plain.digits.kg ? fmtNum(survey.plain.digits.kg.score, lang, 1) : '—'} · cm:{' '}
                  {survey.plain.digits.cm ? fmtNum(survey.plain.digits.cm.score, lang, 1) : '—'} ·{' '}
                  {lang === 'fr' ? 'PB' : 'MUAC'}:{' '}
                  {survey.plain.digits.muac ? fmtNum(survey.plain.digits.muac.score, lang, 1) : '—'}
                </div>
              </div>
            </div>

            <div class="edge-row">
              <div class="edge-left">5</div>
              <div class="edge-right">
                <strong>{t.checks.plain.impossible}</strong>
                <div class="check-meta num">
                  HAZ:{' '}
                  {survey.plain.impossible.haz !== null
                    ? `${fmtNum(survey.plain.impossible.haz, lang, 1)}%`
                    : '—'}{' '}
                  · WAZ:{' '}
                  {survey.plain.impossible.waz !== null
                    ? `${fmtNum(survey.plain.impossible.waz, lang, 1)}%`
                    : '—'}{' '}
                  · WHZ:{' '}
                  {survey.plain.impossible.whz !== null
                    ? `${fmtNum(survey.plain.impossible.whz, lang, 1)}%`
                    : '—'}{' '}
                  · {lang === 'fr' ? 'au moins un' : 'any'}:{' '}
                  {survey.plain.impossible.any !== null
                    ? `${fmtNum(survey.plain.impossible.any, lang, 1)}%`
                    : '—'}
                </div>
              </div>
            </div>

            <div class="edge-row">
              <div class="edge-left">6</div>
              <div class="edge-right">
                <strong>{t.checks.plain.spread}</strong>
                <div class="check-meta num">
                  HAZ: {survey.plain.spread.haz ? fmtNum(survey.plain.spread.haz.sd, lang, 2) : '—'} · WAZ:{' '}
                  {survey.plain.spread.waz ? fmtNum(survey.plain.spread.waz.sd, lang, 2) : '—'} · WHZ:{' '}
                  {survey.plain.spread.whz ? fmtNum(survey.plain.spread.whz.sd, lang, 2) : '—'}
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
                        ? `${k.toUpperCase()} ${lang === 'fr' ? 'asymétrie' : 'skew'} ${fmtNum(m.skew, lang, 2)}, ${lang === 'fr' ? 'aplatissement' : 'kurtosis'} ${fmtNum(m.excessKurtosis + 3, lang, 2)}`
                        : `${k.toUpperCase()} —`;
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
