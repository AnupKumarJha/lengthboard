// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Tonight view (S9) and Blind re-measurement slip (S13).
 * Always places the urgent referral alert (MUAC < 115 mm or oedema) first before any statistics.
 */
import { useMemo, useState } from 'preact/hooks';
import {
  beyond,
  clusterName,
  digitStory,
  FEWEST_IN_UNIT,
  lastDigits,
  remeasureSlip,
  type Scored,
  type Survey,
  seedFrom,
  surveyLimits,
  tonight,
  type UnitFinding,
  type UnitReport,
} from '../../core/index.ts';
import { dicts, fmt, fmtDate, fmtInt, fmtNum, fmtRead, type Lang } from '../../i18n/index.ts';

interface TonightSectionProps {
  survey: Survey;
  fingerprint: string;
  lang: Lang;
  onLoadDistrictG: () => void;
  onPrintSlip: () => void;
}

function MiniDigitStrip({ counts, label }: { counts: readonly number[]; label: string }) {
  const max = Math.max(1, ...counts);
  return (
    <svg
      viewBox="0 0 260 66"
      style={{ display: 'block', width: '100%', maxWidth: '280px', height: 'auto', marginBlock: '6px' }}
      role="img"
      aria-label={label}
    >
      <rect x={0} y={0} width={260} height={50} fill="var(--panel)" />
      {counts.map((c, d) => {
        const h = (c / max) * 42;
        const x = 8 + d * 25;
        return (
          <g key={d}>
            <rect
              x={x}
              y={48 - h}
              width={16}
              height={Math.max(1, h)}
              fill={d === 0 || d === 5 ? 'var(--ink)' : 'var(--control)'}
            />
            <text x={x + 8} y={62} text-anchor="middle" font-size={12} fill="var(--ink-2)" class="num">
              {d}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function MiniSpreadStrip({
  values,
  allValues,
  label,
}: {
  values: readonly number[];
  allValues: readonly number[];
  label: string;
}) {
  const xOf = (z: number) => 10 + ((Math.max(-5, Math.min(5, z)) + 5) / 10) * 260;
  return (
    <svg
      viewBox="0 0 280 54"
      style={{ display: 'block', width: '100%', maxWidth: '300px', height: 'auto', marginBlock: '6px' }}
      role="img"
      aria-label={label}
    >
      <rect x={10} y={6} width={260} height={28} fill="var(--panel)" />
      {[-4, -2, 0, 2, 4].map((t) => (
        <g key={t}>
          <line x1={xOf(t)} x2={xOf(t)} y1={6} y2={34} stroke="var(--hair)" stroke-width={1} />
          <text x={xOf(t)} y={48} text-anchor="middle" font-size={12} fill="var(--ink-2)" class="num">
            {t}
          </text>
        </g>
      ))}
      {allValues.slice(0, 200).map((z, i) => (
        <line key={`a${i}`} x1={xOf(z)} x2={xOf(z)} y1={8} y2={18} stroke="var(--hair)" stroke-width={1} />
      ))}
      {values.map((z, i) => (
        <line key={`u${i}`} x1={xOf(z)} x2={xOf(z)} y1={18} y2={32} stroke="var(--ink)" stroke-width={1.6} />
      ))}
    </svg>
  );
}

/** The readings a digit test looked at. */
const readDigits = (f: UnitFinding, children: readonly Scored[]) =>
  lastDigits(
    children.map((c) => (f.test === 'digitsHeight' ? c.cm : f.test === 'digitsWeight' ? c.kg : c.muacMm)),
    f.test === 'digitsMuac' ? 'whole' : 'tenth',
  );

export function TonightSection({
  survey,
  fingerprint,
  lang,
  onLoadDistrictG,
  onPrintSlip,
}: TonightSectionProps) {
  const t = dicts[lang];
  const hasTeams = survey.teams.length > 0;
  const hasClusters = survey.clusters.length > 0;
  const [by, setBy] = useState<'team' | 'cluster'>(hasTeams ? 'team' : 'cluster');
  const [dayIdx, setDayIdx] = useState<number>(Math.max(0, survey.dates.length - 1));
  const [slipOpen, setSlipOpen] = useState(false);
  const [selectedClusters, setSelectedClusters] = useState<string[] | null>(null);

  const colon = lang === 'fr' ? '\u00a0:' : ':';
  const activeBy: 'team' | 'cluster' = by === 'team' && hasTeams ? 'team' : 'cluster';
  const untilDate =
    survey.dates.length > 0 ? survey.dates[Math.min(dayIdx, survey.dates.length - 1)] : undefined;

  const units: UnitReport[] = useMemo(
    () => tonight(survey.scored, activeBy, { until: untilDate }),
    [survey.scored, activeBy, untilDate],
  );

  const soFarChildren = useMemo(
    () =>
      untilDate ? survey.scored.filter((c) => c.measured !== null && c.measured <= untilDate) : survey.scored,
    [survey.scored, untilDate],
  );
  const rowDates = new Map(survey.scored.map((c) => [c.row, c.measured]));
  const urgentRows = survey.urgentRows.filter((row) => {
    const date = rowDates.get(row);
    return !untilDate || !date || date <= untilDate;
  });
  const inScope = new Set(soFarChildren.map((c) => c.row));
  const analysedRows = new Set(survey.scored.map((c) => c.row));
  // Rows that were left out have no date we can trust, so they stay on the list every evening.
  const armLost = survey.armNotRead.filter((row) => inScope.has(row) || !analysedRows.has(row));
  const oedemaRead = !survey.opened.guards.some((g) => g.id === 'G20');
  const limitsSoFar = useMemo(() => surveyLimits(soFarChildren), [soFarChildren]);
  const allWhz = useMemo(
    () => soFarChildren.map((c) => c.z.whz).filter((z): z is number => z !== null),
    [soFarChildren],
  );

  const firstUnits = units.filter((u) => u.findings.some((f) => f.level === 'first'));
  const maybeUnits = units.filter(
    (u) => !u.findings.some((f) => f.level === 'first') && u.findings.some((f) => f.level === 'maybe'),
  );
  const quietUnits = units.filter((u) => !u.tooFew && u.findings.every((f) => f.level === 'quiet'));
  const fewUnits = units.filter((u) => u.tooFew);

  // The slip covers one evening, so only the clusters visited that day can be ticked, each with its team beside it.
  const tonightChildren = useMemo(
    () => (untilDate ? soFarChildren.filter((c) => c.measured === untilDate) : soFarChildren),
    [soFarChildren, untilDate],
  );
  const teamsOf = useMemo(() => {
    const out = new Map<string, Set<string>>();
    for (const c of tonightChildren) {
      const name = clusterName(c);
      if (name === null) continue;
      const teams = out.get(name) ?? new Set();
      if (c.team !== null) teams.add(c.team);
      out.set(name, teams);
    }
    return out;
  }, [tonightChildren]);
  const allClusters = useMemo(
    () => [...teamsOf.keys()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })),
    [teamsOf],
  );

  // Default slip scope: chosen evening, or first-level units, or all children
  const defaultClusters = useMemo(() => {
    if (!untilDate && firstUnits.length > 0) {
      return [...new Set(firstUnits.flatMap((u) => u.clusters))];
    }
    return allClusters;
  }, [firstUnits, allClusters, untilDate]);

  const activeSlipClusters = selectedClusters ?? defaultClusters;

  const slipData = useMemo(() => {
    if (!slipOpen) return null;
    const set = new Set(activeSlipClusters);
    const scope = soFarChildren
      .filter((c) => {
        if (untilDate && c.measured !== untilDate) return false;
        const name = clusterName(c);
        return name === null ? selectedClusters === null : set.has(name);
      })
      .map((c) => c.row);
    const dayNum = untilDate ? Number(untilDate.replace(/-/g, '')) : 0;
    const seed = seedFrom(fingerprint) ^ dayNum;
    return { seed, ...remeasureSlip(soFarChildren, scope, seed) };
  }, [slipOpen, activeSlipClusters, selectedClusters, soFarChildren, untilDate, fingerprint, survey.scored]);

  const slipGroups = useMemo(() => {
    const groups = new Map<string, number[]>();
    slipData?.slip.forEach((row, i) => {
      const name = (hasTeams ? row.team : row.cluster) ?? '—';
      const list = groups.get(name) ?? [];
      list.push(i);
      groups.set(name, list);
    });
    return [...groups];
  }, [slipData, hasTeams]);
  const hasLabel = slipData?.slip.some((r) => r.label);
  const hasHousehold = slipData?.slip.some((r) => r.household);
  const rowMap = useMemo(() => new Map(survey.scored.map((c) => [c.row, c])), [survey.scored]);

  const listDigits = (digits: readonly number[]) =>
    new Intl.ListFormat(lang, { type: 'conjunction' }).format(digits.map(String));

  /** The evening on its own. The mark counts every day so far, and would otherwise hide that a team has improved. */
  const describeEvening = (f: UnitFinding, own: readonly Scored[]): string | null => {
    if (!untilDate || dayIdx === 0) return null;
    const evening = own.filter((c) => c.measured === untilDate);
    if (evening.length === 0) return t.tonight.eveningNone;
    if (f.test === 'flags') {
      const known = evening.filter((c) => c.z.whz !== null);
      const out = known.filter((c) => beyond(c.z.whz, 'whz', limitsSoFar)).length;
      return fmt(t.tonight.eveningFlags, { k: out, n: known.length });
    }
    if (f.test === 'wide' || f.test === 'alike') return fmt(t.tonight.eveningN, { n: evening.length });
    const all = readDigits(f, own);
    const d = readDigits(f, evening);
    if (!all || !d || !digitStory(all).roundsTo0or5) return null;
    const said = fmt(t.tonight.evening05, { k: d.endIn0or5, n: d.n });
    return d.endIn0or5 <= d.n / 5 ? `${said} ${t.tonight.eveningBetter}` : said;
  };

  const describeFinding = (f: UnitFinding, u: UnitReport) => {
    const own = soFarChildren.filter((c) => (activeBy === 'team' ? c.team : clusterName(c)) === u.unit);
    const evening = describeEvening(f, own);
    if (f.test === 'digitsHeight' || f.test === 'digitsWeight' || f.test === 'digitsMuac') {
      const d = readDigits(f, own);
      if (!d) return { text: '', evening, chart: null };
      const story = digitStory(d);
      const digits = [
        fmt(t.tonight.findings.oftenDigits, { m: story.often.length, list: listDigits(story.often) }),
        story.rare.length > 0
          ? fmt(t.tonight.findings.rareDigits, { m: story.rare.length, list: listDigits(story.rare) })
          : '',
      ]
        .join(' ')
        .trim();
      const copy =
        f.test === 'digitsHeight' && !story.roundsTo0or5
          ? t.tonight.findings.digitsHeightOther
          : t.tonight.findings[f.test];
      return {
        text: fmt(copy, {
          k: d.endIn0or5,
          n: d.n,
          e: Math.round(d.n * 0.2),
          v: fmtNum(f.value, lang, 1),
          digits,
        }),
        evening,
        chart: <MiniDigitStrip counts={d.counts} label={digits} />,
      };
    }
    if (f.test === 'flags') {
      return {
        text: fmt(t.tonight.findings.flags, { k: Math.round(f.value), n: f.n }),
        evening,
        chart: null,
      };
    }
    const ownWhz = own.map((c) => c.z.whz).filter((z): z is number => z !== null);
    return {
      text: fmt(f.test === 'wide' ? t.tonight.findings.wide : t.tonight.findings.alike, {
        v: fmtNum(f.value, lang, 2),
      }),
      evening,
      chart: <MiniSpreadStrip values={ownWhz} allValues={allWhz} label={t.checks.items.spread.name} />,
    };
  };

  const describeFew = (u: UnitReport): string => {
    if (!u.rounded) return fmt(t.tonight.childrenCount, { n: u.n });
    const { of, count, n } = u.rounded;
    return fmt(of === 'height' ? t.tonight.fewHeight : t.tonight.fewArm, {
      k: count,
      n,
      e: fmtNum(n / 5, lang, n < 10 ? 1 : 0),
    });
  };

  return (
    <section id="tonight" class="board-section">
      <h2>{t.tonight.title}</h2>

      {/* Urgent referral alert FIRST before any percentage or unit check (Spec chapter 7) */}
      {urgentRows.length > 0 && (
        <div class="notice-bar" role="alert">
          <strong>
            ! {fmt(oedemaRead ? t.tonight.ill : t.tonight.illArm, { n: fmtInt(urgentRows.length, lang) })}
          </strong>
          <div style={{ fontSize: '14px', color: 'var(--ink-2)' }} class="num">
            {fmt(t.tonight.illRows, { rows: urgentRows.join(', ') })}
          </div>
        </div>
      )}

      {/* What the reminder above cannot know */}
      {(armLost.length > 0 || !oedemaRead) && (
        <div class="notice-bar">
          {armLost.length > 0 && (
            <div>
              <strong>! {fmt(t.tonight.armLost, { n: armLost.length })}</strong>{' '}
              <span class="num">{fmt(t.tonight.illRows, { rows: armLost.join(', ') })}</span>
            </div>
          )}
          {!oedemaRead && <div>{t.tonight.noOedema}</div>}
        </div>
      )}

      {/* Evening ruler when dates exist */}
      {survey.dates.length > 1 && untilDate && (
        <div style={{ marginBlock: '14px 18px', background: 'var(--panel)', padding: '12px 14px' }}>
          <div style={{ fontWeight: 600, marginBlockEnd: '6px' }} class="num">
            {fmt(t.tonight.until, {
              d: fmtDate(untilDate, lang),
              n: fmtInt(soFarChildren.length, lang),
            })}
          </div>
          <div class="exp-slider-wrap">
            <input
              type="range"
              class="exp-range"
              min={0}
              max={survey.dates.length - 1}
              step={1}
              value={dayIdx}
              aria-label={t.tonight.eveningLabel}
              aria-valuetext={fmt(t.tonight.until, { d: fmtDate(untilDate, lang), n: soFarChildren.length })}
              onInput={(e) => {
                setSelectedClusters(null);
                setDayIdx(Number((e.currentTarget as HTMLInputElement).value));
              }}
            />
            <svg
              viewBox="0 0 600 58"
              style={{ display: 'block', width: '100%', height: 'auto' }}
              aria-hidden="true"
            >
              <rect x={0} y={20} width={600} height={32} fill="var(--paper)" stroke="var(--hair)" />
              {survey.dates.map((d, i) => {
                const x = 20 + (i / Math.max(1, survey.dates.length - 1)) * 530;
                return (
                  <g key={d}>
                    <line x1={x} x2={x} y1={20} y2={38} stroke="var(--ink)" stroke-width={1.5} />
                  </g>
                );
              })}
              {(() => {
                const fx = 20 + (dayIdx / Math.max(1, survey.dates.length - 1)) * 530;
                return (
                  <g>
                    <rect x={fx - 18} y={6} width={36} height={48} rx={2} fill="var(--wood)" />
                    <line x1={fx} x2={fx} y1={2} y2={56} stroke="var(--wood-dark)" stroke-width={2.5} />
                  </g>
                );
              })()}
            </svg>
          </div>
          <div class="num" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px' }}>
            <span>{fmtDate(survey.dates[0] ?? '', lang)}</span>
            <span>{fmtDate(survey.dates.at(-1) ?? '', lang)}</span>
          </div>
        </div>
      )}

      {/* Teams / Clusters toggle */}
      <div class="tonight-controls no-print">
        <fieldset class="btn-seg">
          <legend class="sr-only">{t.tonight.title}</legend>
          <button
            type="button"
            disabled={!hasTeams}
            aria-pressed={activeBy === 'team'}
            onClick={() => setBy('team')}
          >
            {t.tonight.teams}
          </button>
          <button
            type="button"
            disabled={!hasClusters}
            aria-pressed={hasClusters && activeBy === 'cluster'}
            onClick={() => setBy('cluster')}
          >
            {t.tonight.clusters}
          </button>
        </fieldset>
        {!hasTeams && (
          <span style={{ fontSize: '15px', color: 'var(--ink-2)' }}>
            {hasClusters ? t.tonight.noTeamHint : t.tonight.noUnitHint}{' '}
            <button type="button" class="btn btn-ghost btn-small" onClick={onLoadDistrictG}>
              {t.tonight.loadTeamExample}
            </button>
          </span>
        )}
      </div>

      {/* Look here first */}
      {firstUnits.length > 0 && (
        <div class="edge-list" style={{ marginBlockEnd: '18px' }}>
          {firstUnits.map((u) => (
            <div key={u.unit} class="edge-row">
              <div class="edge-left">
                <div>
                  {fmt(activeBy === 'team' ? t.tonight.teamUnit : t.tonight.clusterUnit, { u: u.unit })}
                </div>
                <div style={{ fontSize: '14px', color: 'var(--ink-2)', fontWeight: 400 }}>
                  {fmt(t.tonight.childrenCount, { n: fmtInt(u.n, lang) })}
                </div>
              </div>
              <div class="edge-right">
                <span class="flag-badge flag-first">{t.tonight.first}</span>
                {u.findings
                  .filter((f) => f.level === 'first')
                  .map((f, i) => {
                    const info = describeFinding(f, u);
                    return (
                      <div key={f.test} style={{ marginBlock: '8px 10px' }}>
                        <p style={{ margin: '0 0 4px', maxWidth: '64ch' }}>{info.text}</p>
                        {info.evening && (i === 0 || info.evening !== t.tonight.eveningNone) && (
                          <p class="evening-line">
                            {fmt(t.tonight.since, { d: fmtDate(survey.dates[0] ?? '', lang) })}{' '}
                            <strong>{info.evening}</strong>
                          </p>
                        )}
                        {info.chart}
                      </div>
                    );
                  })}
                {u.meanWhz !== null && (
                  <p style={{ fontSize: '14px', color: 'var(--ink-2)', margin: '4px 0 0' }}>
                    {fmt(t.tonight.meanNote, { m: fmtNum(u.meanWhz, lang, 2) })}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Could be chance */}
      {maybeUnits.length > 0 && (
        <details style={{ marginBlock: '12px' }}>
          <summary
            style={{
              cursor: 'pointer',
              minHeight: '44px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <span class="flag-badge flag-maybe">{t.tonight.maybe}</span>
            <span class="num">({maybeUnits.length})</span>
          </summary>
          <div class="edge-list" style={{ marginBlockStart: '10px' }}>
            {maybeUnits.map((u) => (
              <div key={u.unit} class="edge-row">
                <div class="edge-left">
                  <div>
                    {fmt(activeBy === 'team' ? t.tonight.teamUnit : t.tonight.clusterUnit, { u: u.unit })}
                  </div>
                  <div style={{ fontSize: '14px', color: 'var(--ink-2)', fontWeight: 400 }}>{u.n}</div>
                </div>
                <div class="edge-right">
                  {u.findings
                    .filter((f) => f.level === 'maybe')
                    .map((f) => (
                      <p key={f.test} style={{ margin: '0 0 6px', fontSize: '15px', maxWidth: '64ch' }}>
                        {describeFinding(f, u).text}
                      </p>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </details>
      )}

      {/* Quiet & Too few */}
      {quietUnits.length > 0 && (
        <p style={{ fontSize: '15px', color: 'var(--ink-2)', marginBlock: '10px 4px', maxWidth: '68ch' }}>
          <strong>
            {t.tonight.quiet}
            {colon}
          </strong>{' '}
          {quietUnits
            .map((u) => fmt(activeBy === 'team' ? t.tonight.teamUnit : t.tonight.clusterUnit, { u: u.unit }))
            .join(', ')}
        </p>
      )}
      {fewUnits.length > 0 && (
        <div class="few-units">
          <p>
            <strong>{t.tonight.few}.</strong> {fmt(t.tonight.fewWhy, { min: FEWEST_IN_UNIT })}
          </p>
          <ul>
            {fewUnits.map((u) => (
              <li key={u.unit}>
                <strong>
                  {fmt(activeBy === 'team' ? t.tonight.teamUnit : t.tonight.clusterUnit, { u: u.unit })}
                  {colon}
                </strong>{' '}
                {describeFew(u)}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p style={{ fontSize: '15px', color: 'var(--ink-2)', marginBlock: '14px 8px', maxWidth: '66ch' }}>
        {t.tonight.odds}
      </p>

      <div style={{ marginBlock: '14px' }}>
        <h3>{t.tonight.cannotSeeTitle}</h3>
        <p style={{ marginBlock: '4px 12px', maxWidth: '66ch', fontSize: '15px', color: 'var(--ink-2)' }}>
          {t.tonight.cannotSee}
        </p>
        <button type="button" class="btn no-print" onClick={() => setSlipOpen((o) => !o)}>
          {t.tonight.makeSlip}
        </button>
      </div>

      {/* Blind re-measurement slip (S13) */}
      {slipOpen && slipData && (
        <div class="blind-slip">
          <h3 style={{ marginBlockStart: 0 }}>{t.slip.title}</h3>
          <p style={{ fontSize: '15px', color: 'var(--ink-2)', maxWidth: '66ch' }}>{t.slip.subtitle}</p>

          {allClusters.length > 0 && (
            <fieldset class="no-print slip-clusters">
              <legend>
                {untilDate
                  ? fmt(t.slip.clustersLegend, { d: fmtDate(untilDate, lang) })
                  : t.slip.clustersLegendAll}
              </legend>
              {allClusters.map((cl) => {
                const on = activeSlipClusters.includes(cl);
                return (
                  <label key={cl} class="check-opt" style={{ fontSize: '14px' }}>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => {
                        setSelectedClusters(
                          on ? activeSlipClusters.filter((x) => x !== cl) : [...activeSlipClusters, cl],
                        );
                      }}
                    />
                    <span class="num">
                      {fmt(t.tonight.clusterUnit, { u: cl })}
                      {(teamsOf.get(cl)?.size ?? 0) > 0 &&
                        ` (${[...(teamsOf.get(cl) ?? [])].map((u) => fmt(t.tonight.teamUnit, { u })).join(', ')})`}
                    </span>
                  </label>
                );
              })}
            </fieldset>
          )}

          {slipData.slip.length > 0 && !hasHousehold && !hasLabel && (
            <p class="notice-bar">
              <strong>! {t.slip.noId}</strong>
            </p>
          )}
          <div class="no-print" style={{ marginBlockEnd: '14px' }}>
            <button type="button" class="btn" disabled={!slipGroups.length} onClick={onPrintSlip}>
              {t.slip.printSlip}
            </button>
          </div>

          {slipGroups.map(([name, indices]) => (
            <section key={name} class="slip-group">
              <h4>
                {fmt(hasTeams ? t.tonight.teamUnit : t.tonight.clusterUnit, { u: name })} ·{' '}
                {t.slip.teamHeading} {untilDate ? fmtDate(untilDate, lang) : ''}
              </h4>
              <div
                class="table-scroll"
                // biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable table must be keyboard-focusable
                tabIndex={0}
              >
                <table class="data-table print-table">
                  <thead>
                    <tr>
                      <th>{t.slip.cols.line}</th>
                      <th>{t.slip.cols.cluster}</th>
                      {hasTeams && <th>{t.slip.cols.team}</th>}
                      <th>{t.slip.cols.row}</th>
                      {hasHousehold && <th>{t.slip.cols.household}</th>}
                      {hasLabel && <th>{t.slip.cols.id}</th>}
                      <th>{t.slip.cols.sex}</th>
                      <th>{t.slip.cols.months}</th>
                      <th>{t.slip.cols.kg}</th>
                      <th>{t.slip.cols.cm}</th>
                      <th>{t.slip.cols.pos}</th>
                      <th>{t.slip.cols.arm}</th>
                      <th>{t.slip.cols.swelling}</th>
                      <th>{lang === 'fr' ? 'Heure et initiales' : 'Time and initials'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {indices.map((i) => {
                      const r = slipData.slip[i];
                      if (!r) return null;
                      return (
                        <tr key={r.row}>
                          <td class="num">{i + 1}</td>
                          <td class="num">{r.cluster ?? '—'}</td>
                          {hasTeams && <td class="num">{r.team ?? '—'}</td>}
                          <td class="num">{r.row}</td>
                          {hasHousehold && <td>{r.household}</td>}
                          {hasLabel && <td>{r.label}</td>}
                          <td>{r.sex === 'boy' ? 'M' : r.sex === 'girl' ? 'F' : '—'}</td>
                          <td class="num">{r.months !== null ? fmtNum(r.months, lang, 1) : '—'}</td>
                          <td />
                          <td />
                          <td />
                          <td />
                          <td />
                          <td />
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
          <div class="print-page-break" style={{ marginBlockStart: '24px' }}>
            <h4>{t.slip.keyHeading}</h4>
            <p style={{ fontSize: '14px', color: 'var(--ink-2)', maxWidth: '66ch' }}>
              {t.slip.keyCaveat} ({fmt(t.slip.seed, { seed: slipData.seed >>> 0 })})
            </p>
            <div
              class="table-scroll"
              // biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable table must be keyboard-focusable
              tabIndex={0}
            >
              <table class="data-table print-table">
                <thead>
                  <tr>
                    <th>{t.slip.cols.line}</th>
                    <th>{t.slip.cols.row}</th>
                    <th>{t.slip.cols.reason}</th>
                    <th>{t.slip.cols.firstValues}</th>
                    <th>{t.slip.cols.suspect}</th>
                  </tr>
                </thead>
                <tbody>
                  {slipData.key.map((k, i) => {
                    const orig = rowMap.get(k.row);
                    return (
                      <tr key={k.row}>
                        <td class="num">{i + 1}</td>
                        <td class="num">{k.row}</td>
                        <td>{t.slip.reasons[k.reason]}</td>
                        <td class="num">
                          {orig
                            ? `${orig.kg === null ? '—' : fmtRead(orig.kg, lang)} kg, ${orig.cm === null ? '—' : fmtRead(orig.cm, lang)} cm${orig.muacMm ? `, ${orig.muacMm} mm` : ''}`
                            : '—'}
                        </td>
                        <td>{k.suspect ? t.slip.suspects[k.suspect] : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
