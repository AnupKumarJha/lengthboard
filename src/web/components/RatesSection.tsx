// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Rates and margins of error (S11): caliper marks on a percent ruler, blind-spot warning,
 * opt-in older linear range (showing negatives honestly), MUAC coloured tape, table-rule switcher,
 * design effect in plain words, and de Onis 2019 severity class.
 */
import { useState } from 'preact/hooks';
import {
  blindSpot,
  type Estimate,
  findRate,
  type RateKey,
  type Severity,
  type Survey,
  severityClass,
  type TableRule,
} from '../../core/index.ts';
import { guardText } from '../../i18n/guard-text.ts';
import { dicts, fmt, fmtInt, fmtNum, fmtPct, type Lang } from '../../i18n/index.ts';

interface RatesSectionProps {
  survey: Survey;
  lang: Lang;
  tableRule: TableRule;
  onTableRuleChange: (rule: TableRule) => void;
}

function CaliperBar({
  estSurvey,
  estFixed,
  maxPct,
  showLinear,
  lang,
}: {
  estSurvey: Estimate | null;
  estFixed: Estimate | null;
  maxPct: number;
  showLinear: boolean;
  lang: Lang;
}) {
  const edges = [estSurvey, estFixed].flatMap((e) =>
    !e || e.n < 30
      ? []
      : [
          e.rate * 100,
          ...((showLinear ? e.linear : e.interval) ?? []).map((v) => 100 * v),
          100 * (e.upperIfNone ?? 0),
        ],
  );
  // Whole steps of 5, 10 or 20, so that the marks under the scale are numbers a person can read between.
  const top = Math.max(maxPct, ...edges);
  const step = [5, 10].find((s) => top / s <= 6) ?? 20;
  maxPct = Math.ceil(top / step) * step;
  const minPct = showLinear ? Math.floor(Math.min(-step, ...edges) / step) * step : 0;
  const span = maxPct - minPct;
  const xOf = (pct: number) => 12 + ((Math.max(minPct, Math.min(maxPct, pct)) - minPct) / span) * 296;
  const zeroX = xOf(0);

  const drawCaliper = (est: Estimate | null, y: number, solid: boolean) => {
    if (!est || est.n < 30) return null;
    const rPct = est.rate * 100;
    const rng = showLinear ? est.linear : est.interval;
    const lo = rng ? rng[0] * 100 : rPct;
    const hi = rng ? rng[1] * 100 : est.upperIfNone ? est.upperIfNone * 100 : rPct;
    const stroke = solid ? 'var(--ink)' : 'var(--control)';
    return (
      <g>
        <line
          x1={xOf(lo)}
          x2={xOf(hi)}
          y1={y}
          y2={y}
          stroke={stroke}
          stroke-width={solid ? 2.2 : 1.6}
          stroke-dasharray={solid ? undefined : '4 2'}
        />
        <line x1={xOf(lo)} x2={xOf(lo)} y1={y - 5} y2={y + 5} stroke={stroke} stroke-width={1.8} />
        <line x1={xOf(hi)} x2={xOf(hi)} y1={y - 5} y2={y + 5} stroke={stroke} stroke-width={1.8} />
        {solid ? (
          <circle cx={xOf(rPct)} cy={y} r={3.5} fill="var(--ink)" />
        ) : (
          <circle cx={xOf(rPct)} cy={y} r={3.5} fill="var(--paper)" stroke="var(--ink)" stroke-width={1.6} />
        )}
      </g>
    );
  };

  const ticks = Array.from({ length: Math.round(span / step) + 1 }, (_, i) => minPct + i * step);

  return (
    <svg
      viewBox="0 0 320 44"
      style={{
        display: 'block',
        width: '100%',
        maxWidth: '340px',
        height: 'auto',
        marginBlock: '4px',
        direction: 'ltr',
      }}
      aria-hidden="true"
    >
      <rect x={12} y={4} width={296} height={24} fill="var(--panel)" />
      {showLinear && (
        <line x1={zeroX} x2={zeroX} y1={2} y2={30} stroke="var(--wood-dark)" stroke-width={1.4} />
      )}
      {ticks.map((tk) => (
        <g key={tk}>
          <line x1={xOf(tk)} x2={xOf(tk)} y1={24} y2={30} stroke="var(--ink-2)" stroke-width={1} />
          <text x={xOf(tk)} y={41} text-anchor="middle" font-size={11} fill="var(--ink-2)" class="num">
            {fmtPct(tk, lang, 0)}
          </text>
        </g>
      ))}
      {drawCaliper(estSurvey, 11, true)}
      {drawCaliper(estFixed, 21, false)}
    </svg>
  );
}

function MuacTape({ values, lang }: { values: readonly number[]; lang: Lang }) {
  const t = dicts[lang];
  const minMm = Math.min(90, Math.floor(Math.min(...values) / 10) * 10);
  const maxMm = Math.max(200, Math.ceil(Math.max(...values) / 10) * 10);
  const xOf = (mm: number) => 12 + ((Math.max(minMm, Math.min(maxMm, mm)) - minMm) / (maxMm - minMm)) * 576;
  const ticks: number[] = [];
  for (let m = minMm; m <= maxMm; m += 5) ticks.push(m);

  // Count per mm for clean mark stack above tape
  const counts = new Map<number, number>();
  let maxCnt = 1;
  for (const v of values) {
    const k = Math.floor(v);
    if (k < minMm || k > maxMm) continue;
    const n = (counts.get(k) ?? 0) + 1;
    counts.set(k, n);
    if (n > maxCnt) maxCnt = n;
  }

  return (
    <div class="tape-box">
      <div style={{ fontWeight: 600, fontSize: '15px', marginBlockEnd: '8px' }}>{t.rates.tapeTitle}</div>
      <svg
        viewBox="0 0 600 108"
        style={{ display: 'block', width: '100%', height: 'auto', direction: 'ltr' }}
        role="img"
        aria-label={t.rates.tapeTitle}
      >
        {/* Child marks above the tape */}
        {[...counts.entries()].map(([mm, cnt]) => {
          const h = (cnt / maxCnt) * 44;
          return (
            <line
              key={`m${mm}`}
              x1={xOf(mm)}
              x2={xOf(mm)}
              y1={48 - h}
              y2={48}
              stroke="var(--ink)"
              stroke-width={3}
            />
          );
        })}

        {/* The coloured MUAC tape: red < 115, yellow 115-125, green >= 125, each outlined in 1.5px ink */}
        <rect
          x={xOf(minMm)}
          y={52}
          width={xOf(115) - xOf(minMm)}
          height={28}
          fill="var(--tape-red)"
          stroke="var(--ink)"
          stroke-width={1.5}
        />
        <rect
          x={xOf(115)}
          y={52}
          width={xOf(125) - xOf(115)}
          height={28}
          fill="var(--tape-yellow)"
          stroke="var(--ink)"
          stroke-width={1.5}
        />
        <rect
          x={xOf(125)}
          y={52}
          width={xOf(maxMm) - xOf(125)}
          height={28}
          fill="var(--tape-green)"
          stroke="var(--ink)"
          stroke-width={1.5}
        />

        {/* Millimetre graduations */}
        {ticks.map((m) => {
          const isTen = m % 10 === 0;
          return (
            <g key={m}>
              <line
                x1={xOf(m)}
                x2={xOf(m)}
                y1={52}
                y2={52 + (isTen ? 14 : 8)}
                stroke="#16181A"
                stroke-width={isTen ? 1.5 : 1}
              />
              {isTen && (
                <text x={xOf(m)} y={98} text-anchor="middle" font-size={13} fill="var(--ink)" class="num">
                  {m}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div class="tape-legend">
        <span>
          <span class="tape-swatch" style={{ background: 'var(--tape-red)' }} />
          {t.rates.tapeRed}
        </span>
        <span>
          <span class="tape-swatch" style={{ background: 'var(--tape-yellow)' }} />
          {t.rates.tapeYellow}
        </span>
        <span>
          <span class="tape-swatch" style={{ background: 'var(--tape-green)' }} />
          {t.rates.tapeGreen}
        </span>
      </div>
    </div>
  );
}

export function RatesSection({ survey, lang, tableRule, onTableRuleChange }: RatesSectionProps) {
  const t = dicts[lang];
  const [showLinear, setShowLinear] = useState(false);

  const bs = blindSpot(survey.limits.survey);
  const fixedSam = findRate(survey.rates, 'wasting', 'severe', 'fixed');
  const wastingSurvey = findRate(survey.rates, 'wasting', 'all', 'survey');
  const stuntingSurvey = findRate(survey.rates, 'stunting', 'all', 'survey');
  const hasWhz = findRate(survey.rates, 'wasting', 'all', 'fixed') !== null;
  const hasClusters = survey.scored.some((c) => c.cluster !== null);
  const hasPosition = survey.scored.some((c) => c.position !== null);
  const muacValues = survey.scored
    .filter((c) => c.months === null || c.months >= 6)
    .map((c) => c.muacMm)
    .filter((m): m is number => m !== null);

  const formatEst = (est: Estimate | null): { main: string; negative: boolean; rough: boolean } => {
    if (!est) return { main: '—', negative: false, rough: false };
    if (est.n < 30) {
      return {
        main: fmt(t.rates.countsOnly, { cases: est.cases, n: est.n }),
        negative: false,
        rough: false,
      };
    }
    if (est.cases === 0 && est.upperIfNone !== null) {
      return {
        main: fmt(t.rates.noneCases, {
          n: fmtInt(est.n, lang),
          p: fmtNum(est.upperIfNone * 100, lang, 1),
        }),
        negative: false,
        rough: false,
      };
    }
    const pct = fmtPct(est.rate * 100, lang);
    const rng = showLinear ? est.linear : est.interval;
    const toWord = lang === 'fr' ? 'à' : 'to';
    const ofWord = lang === 'fr' ? 'sur' : 'of';
    const negative = Boolean(showLinear && rng && rng[0] < 0);
    const rough = Boolean(rng) && est.df > 0 && est.df < 10;
    const rngTxt = rng
      ? ` (${fmtNum(rng[0] * 100, lang, 1)} ${toWord} ${fmtPct(rng[1] * 100, lang)})`
      : est.df < 1
        ? t.rates.noDf
        : '';
    return {
      main: `${pct}${rngTxt}, ${est.cases} ${ofWord} ${fmtInt(est.n, lang)}`,
      negative,
      rough,
    };
  };

  const groups: { key: RateKey; title: string; maxPct: number; armOnly?: boolean }[] = [
    { key: 'wasting', title: t.rates.wasting, maxPct: 25 },
    { key: 'wastingArm', title: t.rates.wastingArm, maxPct: 25, armOnly: true },
    { key: 'stunting', title: t.rates.stunting, maxPct: 80 },
    { key: 'underweight', title: t.rates.underweight, maxPct: 60 },
  ];

  const severities: { key: Severity; label: string }[] = [
    { key: 'all', label: t.rates.all },
    { key: 'moderate', label: t.rates.moderate },
    { key: 'severe', label: t.rates.severe },
  ];

  const severityLabelFor = (indicator: 'wasting' | 'stunting', est: Estimate | null) => {
    if (!est || est.n < 30 || est.df < 1) return null;
    if (!est.interval && est.upperIfNone === null) return null;
    const lo = est.interval ? severityClass(indicator, est.interval[0] * 100) : severityClass(indicator, 0);
    const hi = est.interval
      ? severityClass(indicator, est.interval[1] * 100)
      : severityClass(indicator, (est.upperIfNone ?? est.rate) * 100);
    const label =
      lo === hi ? t.rates.severityNames[lo] : `${t.rates.severityNames[lo]} – ${t.rates.severityNames[hi]}`;
    return fmt(t.rates.severitySource, { level: label });
  };

  // Group sensitivity by table rule
  const sensMap = new Map<TableRule, { survey?: number | null; fixed?: number | null }>();
  for (const s of survey.sensitivity) {
    const cur = sensMap.get(s.table) ?? {};
    cur[s.rule] = s.wasting;
    sensMap.set(s.table, cur);
  }
  const sensList = [...sensMap.entries()]
    .map(([rule, v]) => {
      const name =
        rule === 'age'
          ? lang === 'fr'
            ? 'âge'
            : 'age'
          : rule === 'recorded'
            ? lang === 'fr'
              ? 'position'
              : 'recorded'
            : `${rule} cm`;
      const a = v.survey != null ? fmtPct(v.survey * 100, lang) : '—';
      const b = v.fixed != null ? fmtPct(v.fixed * 100, lang) : '—';
      return `${name}${lang === 'fr' ? '\u00a0:' : ':'} ${a} / ${b}`;
    })
    .join(' · ');

  return (
    <section id="rates" class="board-section">
      <h2>{t.rates.title}</h2>

      {bs.severeImpossible && survey.limits.survey.low.whz !== undefined && fixedSam && (
        <div class="notice-bar" role="alert">
          <strong>
            !{' '}
            {fmt(t.rates.blind, {
              low: fmtNum(survey.limits.survey.low.whz, lang, 2),
              n: fixedSam.cases,
              p: fixedSam.n >= 30 ? ` (${fmtPct(fixedSam.rate * 100, lang)})` : '',
            })}
          </strong>
        </div>
      )}

      <p>{t.report.notForClinic}</p>
      {survey.opened.guards.some((g) => g.id === 'G20') && (
        <p class="notice-bar">
          {guardText({ id: 'G20', level: 'note', rows: [], count: 0, repair: null, facts: {} }, lang)}
        </p>
      )}
      {!hasClusters && <p style={{ fontSize: '15px', color: 'var(--ink-2)' }}>{t.rates.srsNote}</p>}

      <div
        class="no-print"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '14px',
          alignItems: 'center',
          marginBlock: '10px 18px',
        }}
      >
        <label class="check-opt">
          <input
            type="checkbox"
            checked={showLinear}
            onChange={(e) => setShowLinear((e.currentTarget as HTMLInputElement).checked)}
          />
          <span>{t.rates.showLinear}</span>
        </label>

        {hasWhz && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <label for="table-rule-sel" style={{ fontSize: '15px', color: 'var(--ink-2)' }}>
              {t.rates.tableLine}
            </label>
            <select
              id="table-rule-sel"
              value={String(tableRule)}
              onChange={(e) => {
                const v = (e.currentTarget as HTMLSelectElement).value;
                onTableRuleChange(v === '87' ? 87 : v === '85' ? 85 : v === 'recorded' ? 'recorded' : 'age');
              }}
            >
              <option value="age">{lang === 'fr' ? "Selon l'âge (OMS)" : 'By age (WHO rule)'}</option>
              {hasPosition && (
                <option value="recorded">{lang === 'fr' ? 'Position notée' : 'Recorded position'}</option>
              )}
              <option value="87">87 cm (ENA)</option>
              <option value="85">85 cm</option>
            </select>
          </div>
        )}
      </div>

      {groups.map((grp) => {
        const hasAny = grp.armOnly
          ? findRate(survey.rates, 'wastingArm', 'all', 'none') !== null
          : findRate(survey.rates, grp.key, 'all', 'fixed') !== null;
        if (!hasAny) return null;
        return (
          <div key={grp.key} class="rate-group">
            <h3>{grp.title}</h3>
            <div class="edge-list">
              {severities.map((sev) => {
                const estS = grp.armOnly
                  ? findRate(survey.rates, 'wastingArm', sev.key, 'none')
                  : findRate(survey.rates, grp.key, sev.key, 'survey');
                const estF = grp.armOnly ? null : findRate(survey.rates, grp.key, sev.key, 'fixed');
                const fS = formatEst(estS);
                const fF = formatEst(estF);
                return (
                  <div key={sev.key} class="edge-row">
                    <div class="edge-left" style={{ fontWeight: sev.key === 'all' ? 600 : 400 }}>
                      {sev.label}
                      {/* Global, moderate and severe acute malnutrition: the names used in survey reports. */}
                      {(grp.key === 'wasting' || grp.key === 'wastingArm') && (
                        <div class="acronym">{t.rates.acronyms[sev.key]}</div>
                      )}
                    </div>
                    <div class="edge-right">
                      {((estS && estS.n >= 30) || (estF && estF.n >= 30)) && (
                        <CaliperBar
                          estSurvey={estS}
                          estFixed={estF}
                          maxPct={grp.maxPct}
                          showLinear={showLinear}
                          lang={lang}
                        />
                      )}
                      <div class="rate-row-text">
                        <strong>{fS.main}</strong>
                        {!grp.armOnly && <span class="rate-row-sub"> — {t.rates.surveyRule}</span>}
                        {fS.negative && <span class="rate-row-sub"> ({t.rates.negativeNote})</span>}
                        {fS.rough && <span class="rate-row-sub"> · {t.rates.roughRange}</span>}
                      </div>
                      {!grp.armOnly && estF && (
                        <div class="rate-row-sub num">
                          {fF.main} — {t.rates.fixedRule}
                          {fF.rough && ` · ${t.rates.roughRange}`}
                          {fF.negative ? ` (${t.rates.negativeNote})` : ''}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {grp.key === 'wasting' && severityLabelFor('wasting', wastingSurvey) && (
              <p style={{ fontSize: '14px', color: 'var(--ink-2)', marginBlock: '8px 0' }}>
                {severityLabelFor('wasting', wastingSurvey)}
              </p>
            )}
            {grp.key === 'stunting' && severityLabelFor('stunting', stuntingSurvey) && (
              <p style={{ fontSize: '14px', color: 'var(--ink-2)', marginBlock: '8px 0' }}>
                {severityLabelFor('stunting', stuntingSurvey)}
              </p>
            )}
          </div>
        );
      })}

      {muacValues.length > 0 && <MuacTape values={muacValues} lang={lang} />}

      {hasWhz && (
        <p style={{ fontSize: '14px', color: 'var(--ink-2)', marginBlock: '12px 4px' }}>
          {fmt(t.rates.tableSensitivity, { list: sensList })}
        </p>
      )}

      {wastingSurvey &&
        wastingSurvey.n >= 30 &&
        wastingSurvey.deff !== null &&
        wastingSurvey.deff > 0 &&
        hasClusters && (
          <p style={{ fontSize: '14px', color: 'var(--ink-2)', marginBlock: '4px' }}>
            {fmt(t.rates.deffLine, {
              deff: fmtNum(wastingSurvey.deff, lang, 2),
              eff: fmtInt(Math.round(wastingSurvey.n / Math.max(0.1, wastingSurvey.deff)), lang),
            })}
          </p>
        )}
    </section>
  );
}
