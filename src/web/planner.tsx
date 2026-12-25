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
import { NumberField, readNumber } from './components/NumberField.tsx';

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

  // Defaults reproduce the ENA manual's answers to exercises 2.2, 2.3 and 2.4 (Annex 3) and Annex 2 on open.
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
    document.title = dicts[lang].docTitle.planner;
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
    // A shared link reads the same in both languages.
    for (const [k, v] of [...params]) if (k !== 'tab') params.set(k, v.replace(',', '.'));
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

  // An empty box, or "1,6,2", is said to be unreadable. It is never taken for zero.
  const num = (text: string): number => {
    const n = readNumber(text);
    if (Number.isNaN(n)) throw new PlanError('not-a-number');
    return n;
  };
  try {
    const cl = clusters.trim() ? num(clusters) : undefined;
    const dVal = tab === 'rate' || tab === 'deaths' ? num(deff) : 1;
    warnings = planWarnings({ deff: dVal }).map((w) => t.planner.errors[w]);

    if (tab === 'rate') {
      const r = num(rate);
      const m = num(margin);
      const n = sampleForRate({ rate: r, margin: m, deff: dVal, clusters: cl });
      primaryCount = n;
      primaryUnit = t.planner.results.children;
      perHh = childrenPerHousehold(num(hhSize), num(under5));
      hhCount = households({
        children: n,
        householdSize: num(hhSize),
        shareUnderFive: num(under5),
        nonResponse: num(nonResponse),
      });
      const qStr = cl ? `t(0.975, ${cl - 1})` : '1.96';
      formulaText = `n = ${qStr}² × ${fraction(r)} × ${fraction(100 - r)} × ${dVal} / ${fraction(m)}² = ${n}`;
    } else if (tab === 'camp') {
      const r = num(rate);
      const m = num(margin);
      const pop = num(population);
      const u5 = num(under5);
      const kidsArea = childrenInArea(pop, u5);
      const n = sampleForRate({ rate: r, margin: m, population: kidsArea });
      primaryCount = n;
      primaryUnit = t.planner.results.children;
      perHh = childrenPerHousehold(num(hhSize), u5);
      hhCount = households({
        children: n,
        householdSize: num(hhSize),
        shareUnderFive: u5,
        nonResponse: num(nonResponse),
      });
      formulaText = `N(6–59m) = ${pop} × ${fraction(u5)} × 0.9 = ${kidsArea} · n = ${kidsArea < SMALL_POPULATION ? `n₀ / (1 + n₀ / ${kidsArea})` : 'n₀'} ≈ ${n}`;
    } else if (tab === 'deaths') {
      const dr = num(deathRate);
      const dm = num(deathMargin);
      const dy = num(days);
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
        householdSize: num(hhSize),
        nonResponse: num(nonResponse),
      });
      const qStr = cl ? `t(0.975, ${cl - 1})` : '1.96';
      formulaText = `persons = ${qStr}² × (${dr}/10000) × ${dVal} / ((${dm}/10000)² × ${dy}) = ${persons}`;
    } else {
      const ch = num(childrenOnly);
      perHh = childrenPerHousehold(num(hhSize), num(under5));
      hhCount = households({
        children: ch,
        householdSize: num(hhSize),
        shareUnderFive: num(under5),
        nonResponse: num(nonResponse),
      });
      primaryCount = hhCount;
      primaryUnit = t.planner.results.households;
      formulaText = `households = ${ch} / (${num(hhSize)} × ${fraction(num(under5))} × 0.9) / (1 - ${fraction(num(nonResponse))}) = ${hhCount}`;
    }
  } catch (e) {
    if (e instanceof PlanError) errorMsg = t.planner.errors[e.problem];
    else errorMsg = e instanceof Error ? e.message : 'Error';
  }

  type FieldSpec = {
    id: string;
    symbol: string;
    label: keyof typeof t.planner.fields;
    value: string;
    set: (v: string) => void;
  };
  const field = (
    id: string,
    symbol: string,
    label: FieldSpec['label'],
    value: string,
    set: FieldSpec['set'],
  ): FieldSpec => ({ id, symbol, label, value, set });
  const pRate = field('rate', 'p', 'rate', rate, setRate);
  const pMargin = field('margin', '±d', 'margin', margin, setMargin);
  const pDeff = field('deff', 'DEFF', 'deff', deff, setDeff);
  const pClusters = field('cl', 'k', 'clusters', clusters, setClusters);
  const pHousehold = field('hh', 'HH', 'household', hhSize, setHhSize);
  const pUnder5 = field('u5', '<5', 'under5', under5, setUnder5);
  const pAbsent = field('nr', 'NR', 'nonResponse', nonResponse, setNonResponse);
  const fields: Record<Tab, FieldSpec[]> = {
    rate: [pRate, pMargin, pDeff, pClusters, pHousehold, pUnder5, pAbsent],
    camp: [
      pRate,
      pMargin,
      field('pop', 'N', 'population', population, setPopulation),
      pHousehold,
      pUnder5,
      pAbsent,
    ],
    deaths: [
      field('dr', 'CDR', 'deathRate', deathRate, setDeathRate),
      field('dm', '±d', 'deathMargin', deathMargin, setDeathMargin),
      field('days', 'T', 'days', days, setDays),
      pDeff,
      pClusters,
      pHousehold,
      pAbsent,
    ],
    households: [field('ch', 'n', 'children', childrenOnly, setChildrenOnly), pHousehold, pUnder5, pAbsent],
  };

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
            {fields[tab].map((f) => (
              <NumberField
                key={f.id}
                id={`p-${f.id}`}
                symbol={f.symbol}
                label={t.planner.fields[f.label]}
                value={f.value}
                lang={lang}
                onInput={f.set}
              />
            ))}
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
