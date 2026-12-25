// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Sample-size planner (/planner), reproducing the ENA manual's worked examples.
 * Keeps parameters in the URL query string for sharing without touching any survey data.
 */
import './styles/fonts.ts';
import './styles/board.css';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
  childrenInArea,
  childrenPerHousehold,
  households,
  householdsFromPersons,
  PlanError,
  planWarnings,
  SMALL_POPULATION,
  sampleForDeaths,
  sampleForRate,
} from '../core/index.ts';
import { dicts, fmt, fmtInt, fmtNum, type Lang, loadLang, saveLang } from '../i18n/index.ts';
import { Footer } from './components/Footer.tsx';
import { Header } from './components/Header.tsx';

type Tab = 'rate' | 'camp' | 'deaths' | 'households';

function readParam(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  return new URLSearchParams(window.location.search).get(name) ?? fallback;
}

const fraction = (percent: number) => Number((percent / 100).toPrecision(12));
function PlannerPage() {
  const [lang, setLang] = useState<Lang>(loadLang);
  const [tab, setTab] = useState<Tab>(() => {
    const raw = readParam('tab', 'rate');
    return raw === 'camp' || raw === 'deaths' || raw === 'households' ? raw : 'rate';
  });

  // Defaults reproduce ENA Manual Ex. 2.2, 2.3, 2.4 and Annex 2 on open.
  const [rate, setRate] = useState(() => readParam('rate', '12'));
  const [margin, setMargin] = useState(() => readParam('margin', '3'));
  const [deff, setDeff] = useState(() => readParam('deff', '1.6'));
  const [clusters, setClusters] = useState(() => readParam('clusters', '30'));
  const [population, setPopulation] = useState(() => readParam('population', '2000'));
  const [under5, setUnder5] = useState(() => readParam('under5', '18'));
  const [hhSize, setHhSize] = useState(() => readParam('hh', '6'));
  const [nonResponse, setNonResponse] = useState(() => readParam('nr', '5'));
  const [deathRate, setDeathRate] = useState(() => readParam('dr', '1.6'));
  const [deathMargin, setDeathMargin] = useState(() => readParam('dm', '0.5'));
  const [days, setDays] = useState(() => readParam('days', '95'));
  const [childrenOnly, setChildrenOnly] = useState(() => readParam('children', '483'));

  const t = dicts[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    saveLang(lang);
  }, [lang]);

  useEffect(() => {
    const params = new URLSearchParams();
    params.set('tab', tab);
    if (tab === 'rate') {
      params.set('rate', rate);
      params.set('margin', margin);
      params.set('deff', deff);
      if (clusters) params.set('clusters', clusters);
      params.set('hh', hhSize);
      params.set('under5', under5);
      params.set('nr', nonResponse);
    } else if (tab === 'camp') {
      params.set('rate', rate);
      params.set('margin', margin);
      params.set('population', population);
      params.set('hh', hhSize);
      params.set('under5', under5);
      params.set('nr', nonResponse);
    } else if (tab === 'deaths') {
      params.set('dr', deathRate);
      params.set('dm', deathMargin);
      params.set('days', days);
      params.set('deff', deff);
      if (clusters) params.set('clusters', clusters);
      params.set('hh', hhSize);
      params.set('nr', nonResponse);
    } else {
      params.set('children', childrenOnly);
      params.set('hh', hhSize);
      params.set('under5', under5);
      params.set('nr', nonResponse);
    }
    window.history.replaceState(null, '', `?${params.toString()}`);
  }, [
    tab,
    rate,
    margin,
    deff,
    clusters,
    population,
    under5,
    hhSize,
    nonResponse,
    deathRate,
    deathMargin,
    days,
    childrenOnly,
  ]);

  const switchTab = (next: Tab) => {
    setTab(next);
    if (next === 'rate') {
      setRate('12');
      setMargin('3');
      setDeff('1.6');
      setClusters('30');
      setHhSize('6');
      setUnder5('18');
      setNonResponse('5');
    } else if (next === 'camp') {
      setRate('17');
      setMargin('4');
      setPopulation('2000');
      setHhSize('5.1');
      setUnder5('21');
      setNonResponse('4');
    } else if (next === 'deaths') {
      setDeathRate('1.6');
      setDeathMargin('0.5');
      setDays('95');
      setDeff('1.3');
      setClusters('30');
      setHhSize('6');
      setNonResponse('4');
    } else {
      setChildrenOnly('483');
      setHhSize('5.5');
      setUnder5('18');
      setNonResponse('0');
    }
  };

  let primaryCount: number | null = null;
  let primaryUnit = t.planner.results.children;
  let hhCount: number | null = null;
  let perHh: number | null = null;
  let formulaText = '';
  let errorMsg: string | null = null;
  let warnings: string[] = [];

  try {
    const cl = clusters.trim() ? Number(clusters) : undefined;
    const dVal = Number(deff);
    warnings = planWarnings({ deff: tab === 'rate' || tab === 'deaths' ? dVal : undefined }).map(
      (w) => t.planner.errors[w],
    );

    if (tab === 'rate') {
      const r = Number(rate);
      const m = Number(margin);
      const n = sampleForRate({ rate: r, margin: m, deff: dVal, clusters: cl });
      primaryCount = n;
      primaryUnit = t.planner.results.children;
      perHh = childrenPerHousehold(Number(hhSize), Number(under5));
      hhCount = households({
        children: n,
        householdSize: Number(hhSize),
        shareUnderFive: Number(under5),
        nonResponse: Number(nonResponse),
      });
      const qStr = cl ? `t(0.975, ${cl - 1})` : '1.96';
      formulaText = `n = ${qStr}² × ${fraction(r)} × ${fraction(100 - r)} × ${dVal} / ${fraction(m)}² = ${n}`;
    } else if (tab === 'camp') {
      const r = Number(rate);
      const m = Number(margin);
      const pop = Number(population);
      const u5 = Number(under5);
      const kidsArea = childrenInArea(pop, u5);
      const n = sampleForRate({ rate: r, margin: m, population: kidsArea });
      primaryCount = n;
      primaryUnit = t.planner.results.children;
      perHh = childrenPerHousehold(Number(hhSize), u5);
      hhCount = households({
        children: n,
        householdSize: Number(hhSize),
        shareUnderFive: u5,
        nonResponse: Number(nonResponse),
      });
      formulaText = `N(6–59m) = ${pop} × ${fraction(u5)} × 0.9 = ${kidsArea} · n = ${kidsArea < SMALL_POPULATION ? `n₀ / (1 + n₀ / ${kidsArea})` : 'n₀'} ≈ ${n}`;
    } else if (tab === 'deaths') {
      const dr = Number(deathRate);
      const dm = Number(deathMargin);
      const dy = Number(days);
      const persons = sampleForDeaths({
        ratePer10000PerDay: dr,
        margin: dm,
        days: dy,
        deff: dVal,
        clusters: cl,
      });
      primaryCount = persons;
      primaryUnit = t.planner.results.persons;
      hhCount = householdsFromPersons({
        persons,
        householdSize: Number(hhSize),
        nonResponse: Number(nonResponse),
      });
      const qStr = cl ? `t(0.975, ${cl - 1})` : '1.96';
      formulaText = `persons = ${qStr}² × (${dr}/10000) × ${dVal} / ((${dm}/10000)² × ${dy}) = ${persons}`;
    } else {
      const ch = Number(childrenOnly);
      perHh = childrenPerHousehold(Number(hhSize), Number(under5));
      hhCount = households({
        children: ch,
        householdSize: Number(hhSize),
        shareUnderFive: Number(under5),
        nonResponse: Number(nonResponse),
      });
      primaryCount = hhCount;
      primaryUnit = t.planner.results.households;
      formulaText = `households = ${ch} / (${hhSize} × ${fraction(Number(under5))} × 0.9) / (1 - ${fraction(Number(nonResponse))}) = ${hhCount}`;
    }
  } catch (e) {
    if (e instanceof PlanError) errorMsg = t.planner.errors[e.problem];
    else errorMsg = e instanceof Error ? e.message : 'Error';
  }

  return (
    <div>
      <Header lang={lang} current="planner" onToggleLang={() => setLang((l) => (l === 'en' ? 'fr' : 'en'))} />
      <main class="page-shell">
        <h1>{t.planner.title}</h1>
        <p class="sub-line">{t.planner.subtitle}</p>

        <div class="btn-seg" role="tablist" aria-label={t.planner.title} style={{ marginBlock: '18px' }}>
          {(['rate', 'camp', 'deaths', 'households'] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => switchTab(k)}>
              {t.planner.tabs[k]}
            </button>
          ))}
        </div>

        <div class="planner-grid">
          <div class="edge-list">
            {(tab === 'rate' || tab === 'camp') && (
              <>
                <div class="edge-row">
                  <label class="edge-left" for="p-rate">
                    p
                  </label>
                  <div class="edge-right">
                    <div style={{ fontSize: '14px', color: 'var(--ink-2)' }}>{t.planner.fields.rate}</div>
                    <input
                      id="p-rate"
                      type="number"
                      step="0.1"
                      value={rate}
                      onInput={(e) => setRate(e.currentTarget.value)}
                    />
                  </div>
                </div>
                <div class="edge-row">
                  <label class="edge-left" for="p-margin">
                    ±d
                  </label>
                  <div class="edge-right">
                    <div style={{ fontSize: '14px', color: 'var(--ink-2)' }}>{t.planner.fields.margin}</div>
                    <input
                      id="p-margin"
                      type="number"
                      step="0.1"
                      value={margin}
                      onInput={(e) => setMargin(e.currentTarget.value)}
                    />
                  </div>
                </div>
              </>
            )}

            {tab === 'deaths' && (
              <>
                <div class="edge-row">
                  <label class="edge-left" for="p-dr">
                    CDR
                  </label>
                  <div class="edge-right">
                    <div style={{ fontSize: '14px', color: 'var(--ink-2)' }}>
                      {t.planner.fields.deathRate}
                    </div>
                    <input
                      id="p-dr"
                      type="number"
                      step="0.1"
                      value={deathRate}
                      onInput={(e) => setDeathRate(e.currentTarget.value)}
                    />
                  </div>
                </div>
                <div class="edge-row">
                  <label class="edge-left" for="p-dm">
                    ±d
                  </label>
                  <div class="edge-right">
                    <div style={{ fontSize: '14px', color: 'var(--ink-2)' }}>
                      {t.planner.fields.deathMargin}
                    </div>
                    <input
                      id="p-dm"
                      type="number"
                      step="0.1"
                      value={deathMargin}
                      onInput={(e) => setDeathMargin(e.currentTarget.value)}
                    />
                  </div>
                </div>
                <div class="edge-row">
                  <label class="edge-left" for="p-days">
                    T
                  </label>
                  <div class="edge-right">
                    <div style={{ fontSize: '14px', color: 'var(--ink-2)' }}>{t.planner.fields.days}</div>
                    <input
                      id="p-days"
                      type="number"
                      step="1"
                      value={days}
                      onInput={(e) => setDays(e.currentTarget.value)}
                    />
                  </div>
                </div>
              </>
            )}

            {(tab === 'rate' || tab === 'deaths') && (
              <>
                <div class="edge-row">
                  <label class="edge-left" for="p-deff">
                    DEFF
                  </label>
                  <div class="edge-right">
                    <div style={{ fontSize: '14px', color: 'var(--ink-2)' }}>{t.planner.fields.deff}</div>
                    <input
                      id="p-deff"
                      type="number"
                      step="0.1"
                      value={deff}
                      onInput={(e) => setDeff(e.currentTarget.value)}
                    />
                  </div>
                </div>
                <div class="edge-row">
                  <label class="edge-left" for="p-cl">
                    k
                  </label>
                  <div class="edge-right">
                    <div style={{ fontSize: '14px', color: 'var(--ink-2)' }}>{t.planner.fields.clusters}</div>
                    <input
                      id="p-cl"
                      type="number"
                      step="1"
                      value={clusters}
                      onInput={(e) => setClusters(e.currentTarget.value)}
                    />
                  </div>
                </div>
              </>
            )}

            {tab === 'camp' && (
              <div class="edge-row">
                <label class="edge-left" for="p-pop">
                  N
                </label>
                <div class="edge-right">
                  <div style={{ fontSize: '14px', color: 'var(--ink-2)' }}>{t.planner.fields.population}</div>
                  <input
                    id="p-pop"
                    type="number"
                    step="10"
                    value={population}
                    onInput={(e) => setPopulation(e.currentTarget.value)}
                  />
                </div>
              </div>
            )}

            {tab === 'households' && (
              <div class="edge-row">
                <label class="edge-left" for="p-ch">
                  n
                </label>
                <div class="edge-right">
                  <div style={{ fontSize: '14px', color: 'var(--ink-2)' }}>{t.planner.fields.children}</div>
                  <input
                    id="p-ch"
                    type="number"
                    step="1"
                    value={childrenOnly}
                    onInput={(e) => setChildrenOnly(e.currentTarget.value)}
                  />
                </div>
              </div>
            )}

            <div class="edge-row">
              <label class="edge-left" for="p-hh">
                HH
              </label>
              <div class="edge-right">
                <div style={{ fontSize: '14px', color: 'var(--ink-2)' }}>{t.planner.fields.household}</div>
                <input
                  id="p-hh"
                  type="number"
                  step="0.1"
                  value={hhSize}
                  onInput={(e) => setHhSize(e.currentTarget.value)}
                />
              </div>
            </div>

            {tab !== 'deaths' && (
              <div class="edge-row">
                <label class="edge-left" for="p-u5">
                  &lt;5
                </label>
                <div class="edge-right">
                  <div style={{ fontSize: '14px', color: 'var(--ink-2)' }}>{t.planner.fields.under5}</div>
                  <input
                    id="p-u5"
                    type="number"
                    step="0.5"
                    value={under5}
                    onInput={(e) => setUnder5(e.currentTarget.value)}
                  />
                </div>
              </div>
            )}

            <div class="edge-row">
              <label class="edge-left" for="p-nr">
                NR
              </label>
              <div class="edge-right">
                <div style={{ fontSize: '14px', color: 'var(--ink-2)' }}>{t.planner.fields.nonResponse}</div>
                <input
                  id="p-nr"
                  type="number"
                  step="0.5"
                  value={nonResponse}
                  onInput={(e) => setNonResponse(e.currentTarget.value)}
                />
              </div>
            </div>
          </div>

          <div
            style={{
              background: 'var(--panel)',
              padding: '18px',
              position: 'sticky',
              insetBlockStart: '16px',
            }}
          >
            {errorMsg ? (
              <div class="notice-bar" role="alert" style={{ margin: 0 }}>
                <strong>! {errorMsg}</strong>
              </div>
            ) : (
              <div>
                {warnings.map((w) => (
                  <p key={w} style={{ color: 'var(--wood-dark)', marginBlock: '0 8px', fontWeight: 600 }}>
                    ! {w}
                  </p>
                ))}
                <div class="exp-rates" style={{ marginBlockStart: 0 }}>
                  {primaryCount !== null && (
                    <div class="rate-figure">
                      <strong>{fmtInt(primaryCount, lang)}</strong>
                      <span>{primaryUnit}</span>
                    </div>
                  )}
                  {tab !== 'households' && hhCount !== null && (
                    <div class="rate-figure">
                      <strong>{fmtInt(hhCount, lang)}</strong>
                      <span>{t.planner.results.households}</span>
                    </div>
                  )}
                </div>
                {perHh !== null && (
                  <p style={{ marginBlock: '10px 4px', fontSize: '15px', color: 'var(--ink-2)' }} class="num">
                    {fmt(t.planner.results.perHh, { n: fmtNum(perHh, lang, 3) })}
                  </p>
                )}
                <p class="num" style={{ marginBlock: '6px', fontSize: '14px', color: 'var(--ink-2)' }}>
                  {lang === 'fr'
                    ? formulaText
                        .replace(/(\d)\.(?=\d)/g, '$1,')
                        .replace('persons', 'personnes')
                        .replace('households', 'ménages')
                    : formulaText}
                </p>
                <p style={{ marginBlock: '4px 0', fontSize: '14px', color: 'var(--ink-2)' }}>
                  {t.planner.roundNote}
                </p>
              </div>
            )}
          </div>
        </div>
      </main>
      <Footer lang={lang} />
    </div>
  );
}

const root = document.getElementById('app');
if (root) render(<PlannerPage />, root);
