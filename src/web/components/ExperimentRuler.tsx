// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The horizontal measurement-error ruler with a wooden sliding foot-piece.
 * Uses a real <input type="range"> stretched over the ruler for full keyboard and screen-reader support.
 * Displays both wasting rates (survey-average limits and fixed limits) side by side at the same size.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { dicts, fmt, fmtNum, type Lang } from '../../i18n/index.ts';
import { TRAINING_STUDY } from '../sources.ts';

interface ExperimentRulerProps {
  errorCm: number;
  onChange: (cm: number) => void;
  wastingSurvey: number | null;
  wastingFixed: number | null;
  canRun: boolean;
  lang: Lang;
}

export function ExperimentRuler({
  errorCm,
  onChange,
  wastingSurvey,
  wastingFixed,
  canRun,
  lang,
}: ExperimentRulerProps) {
  const t = dicts[lang];
  const [liveMsg, setLiveMsg] = useState('');
  const timerRef = useRef<number | null>(null);

  const sPct = wastingSurvey !== null ? fmtNum(wastingSurvey * 100, lang, 1) : '—';
  const fPct = wastingFixed !== null ? fmtNum(wastingFixed * 100, lang, 1) : '—';
  const eTxt = fmtNum(errorCm, lang, 1);

  useEffect(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      if (errorCm > 0) {
        setLiveMsg(fmt(t.exp.sliderValue, { e: eTxt, s: sPct, f: fPct }));
      }
    }, 400);
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [errorCm, eTxt, sPct, fPct, t.exp.sliderValue]);

  if (!canRun) {
    return (
      <section class="exp-strip no-print" aria-label={t.exp.label}>
        <p class="exp-label">{t.exp.label}</p>
        <p class="exp-fade-note">{t.exp.needsBoth}</p>
      </section>
    );
  }

  // Ruler geometry in SVG coordinates (always LTR like a physical ruler)
  const vw = 688;
  const h = 88;
  const headW = 20;
  const footW = 44;
  const scaleSpan = vw - headW - footW - 12;
  const cmPx = scaleSpan / 3;
  const footX = headW + errorCm * cmPx;

  const ticks: preact.JSX.Element[] = [];
  for (let i = 0; i <= 30; i++) {
    const x = headW + (i * cmPx) / 10;
    const isCm = i % 10 === 0;
    const isHalf = i % 5 === 0;
    const len = isCm ? 22 : isHalf ? 15 : 9;
    ticks.push(
      <line key={i} x1={x} x2={x} y1={42} y2={42 + len} stroke="var(--ink)" stroke-width={isCm ? 2 : 1.1} />,
    );
    // Hide a number while the sliding block covers it, including the wider mobile type.
    if (isCm && (x + 32 < footX || x + 4 > footX + footW)) {
      ticks.push(
        <text key={`lbl${i}`} x={x + 4} y={78} font-size={16} font-weight={600} fill="var(--ink)" class="num">
          {i / 10}
        </text>,
      );
    }
  }

  const mark06 = headW + TRAINING_STUDY.least * cmPx;
  const mark59 = headW + TRAINING_STUDY.mean * cmPx;
  const mark298 = headW + TRAINING_STUDY.most * cmPx;

  return (
    <section class="exp-strip no-print" aria-label={t.exp.label}>
      <div class="exp-label">{errorCm === 0 ? t.exp.heading : fmt(t.exp.active, { e: eTxt, p: sPct })}</div>

      <div class="exp-slider-wrap">
        <input
          type="range"
          class="exp-range"
          min={0}
          max={3}
          step={0.1}
          value={errorCm}
          aria-label={t.exp.sliderLabel}
          aria-valuetext={fmt(t.exp.sliderValue, { e: eTxt, s: sPct, f: fPct })}
          onInput={(e) => onChange(Number((e.currentTarget as HTMLInputElement).value))}
        />
        <svg
          class="exp-svg"
          viewBox={`0 0 ${vw} ${h}`}
          style={{ display: 'block', width: '100%', height: 'auto' }}
          aria-hidden="true"
        >
          <g class="ruler-references">
            <line x1={mark06} x2={mark06} y1={34} y2={42} stroke="var(--ink-2)" stroke-width={1.2} />
            <text x={mark06} y={14} font-size={13} fill="var(--ink-2)" text-anchor="start">
              {t.exp.marksBest}
            </text>

            <line x1={mark59} x2={mark59} y1={34} y2={42} stroke="var(--ink-2)" stroke-width={1.2} />
            <text x={mark59 + 4} y={32} font-size={13} fill="var(--ink-2)" text-anchor="start">
              {t.exp.marksAvg}
            </text>

            <line x1={mark298} x2={mark298} y1={34} y2={42} stroke="var(--ink-2)" stroke-width={1.2} />
            <text x={mark298} y={32} font-size={13} fill="var(--ink-2)" text-anchor="end">
              {t.exp.marksWorst}
            </text>
          </g>
          {/* Ruler body */}
          <rect x={0} y={42} width={vw} height={42} fill="var(--paper)" stroke="var(--hair)" />
          {ticks}

          {/* Head-board at 0 */}
          <rect x={0} y={22} width={headW} height={64} fill="var(--ink)" />

          {/* Sliding wooden foot-piece */}
          <rect x={footX} y={22} width={footW} height={64} rx={2} fill="var(--wood)" />
          <line x1={footX} x2={footX} y1={18} y2={88} stroke="var(--wood-dark)" stroke-width={2.5} />
          <path
            d={`M${footX + 16} 44v20M${footX + 22} 44v20M${footX + 28} 44v20`}
            stroke="var(--on-wood)"
            stroke-width={1.6}
          />
        </svg>
      </div>

      <div class="mobile-references">
        {t.exp.marksBest} · {t.exp.marksAvg} · {t.exp.marksWorst}
      </div>
      <p class="marks-source">
        {t.exp.marksNote}{' '}
        <a class="source-link" href={TRAINING_STUDY.url} target="_blank" rel="noopener noreferrer">
          {t.exp.marksSource}
        </a>
      </p>
      <div class="exp-rates">
        <div class="rate-figure">
          <strong>
            {sPct}
            {lang === 'fr' ? '\u00a0%' : '%'}
          </strong>
          <span>{t.exp.rateSurvey}</span>
        </div>
        <div class="rate-figure">
          <strong>
            {fPct}
            {lang === 'fr' ? '\u00a0%' : '%'}
          </strong>
          <span>{t.exp.rateFixed}</span>
        </div>
      </div>

      {errorCm === 0 ? (
        <p class="exp-fade-note">{t.exp.invite}</p>
      ) : (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '12px',
            marginBlockStart: '8px',
          }}
        >
          <p class="exp-fade-note" style={{ margin: 0 }}>
            {t.exp.fade}
          </p>
          <button type="button" class="btn btn-secondary btn-small" onClick={() => onChange(0)}>
            {t.exp.back}
          </button>
        </div>
      )}

      <div class="sr-only" aria-live="polite">
        {liveMsg}
      </div>
    </section>
  );
}
