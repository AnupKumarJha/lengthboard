// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Main Lengthboard tool page (/).
 * Opens immediately on the real published Kabul survey (873 children), with the full measuring board
 * on desktop, the folded centimetre ruler, and the interactive measurement-error foot-piece.
 */
import './styles/fonts.ts';
import './styles/board.css';
import { render } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import {
  analyse,
  clusterName,
  digitStory,
  findRate,
  guessMapping,
  lastDigits,
  MAX_INPUT_BYTES,
  openSheet,
  prepareExperiment,
  readText,
  seedFrom,
  setAside,
  sha256Hex,
  type TableRule,
} from '../core/index.ts';
import { dicts, fmt, fmtDate, fmtInt, fmtPct, type Lang, loadLang, saveLang } from '../i18n/index.ts';
import { ChecksSection } from './components/ChecksSection.tsx';
import { ExperimentRuler } from './components/ExperimentRuler.tsx';
import { type FoldedItem, FoldedRuler } from './components/FoldedRuler.tsx';
import { Footer } from './components/Footer.tsx';
import { FullRuler } from './components/FullRuler.tsx';
import { Header } from './components/Header.tsx';
import { type LoadedSurvey, OpenSurveySheet } from './components/OpenSurveySheet.tsx';
import { RatesSection } from './components/RatesSection.tsx';
import { ReportSection } from './components/ReportSection.tsx';
import { SetAsideList } from './components/SetAsideList.tsx';
import { TonightSection } from './components/TonightSection.tsx';

async function loadKabulExample(): Promise<LoadedSurvey> {
  const { kabulCsv } = await import('../data/kabul.generated.ts');
  const bytes = new TextEncoder().encode(kabulCsv);
  const sheet = readText(kabulCsv, 'kabul.csv');
  return {
    name: 'kabul.csv',
    fingerprint: sha256Hex(bytes),
    sheet,
    mapping: guessMapping(sheet),
    isKabulDefault: true,
    repairsLog: [],
  };
}

async function loadDistrictExample(onlyG: boolean): Promise<LoadedSurvey> {
  const { twoDistrictsCsv } = await import('../data/two-districts.generated.ts');
  const raw = readText(twoDistrictsCsv, 'two-districts.csv');
  let sheet = raw;
  let name = 'two-districts.csv';
  if (onlyG) {
    const [header, ...rows] = raw.rows;
    const areaCol = (header ?? []).indexOf('area');
    sheet = {
      ...raw,
      name: 'district-g.csv',
      rows: [header ?? [], ...rows.filter((r) => r[areaCol] === 'District G')],
    };
    name = 'district-g.csv';
  }
  const bytes = new TextEncoder().encode(
    onlyG ? `${sheet.rows.map((r) => r.join(',')).join('\n')}\n` : twoDistrictsCsv,
  );
  return {
    name,
    fingerprint: sha256Hex(bytes),
    sheet,
    mapping: guessMapping(sheet),
    isKabulDefault: false,
    repairsLog: [],
  };
}

function App() {
  const [lang, setLang] = useState<Lang>(loadLang);
  const [loaded, setLoaded] = useState<LoadedSurvey | null>(null);
  const [tableRule, setTableRule] = useState<TableRule>('age');
  const [errorCm, setErrorCm] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [droppedFile, setDroppedFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [showLeftOut, setShowLeftOut] = useState(false);
  const [title, setTitle] = useState('');
  /** The user's own file, which exists nowhere but in this tab. */
  const [ownFile, setOwnFile] = useState(false);

  const t = dicts[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = dicts[lang].docTitle.tool;
    saveLang(lang);
  }, [lang]);

  // The browser shows its own words; the handler only asks for the question. Nothing is stored, so nothing can come back.
  useEffect(() => {
    if (!ownFile) return;
    const ask = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = dicts[lang].leave;
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [ownFile, lang]);

  useEffect(() => {
    void loadKabulExample().then(setLoaded);
  }, []);

  // Reset synthetic experiment to 0 before printing or jumping to the Report section
  useEffect(() => {
    const onBeforePrint = () => setErrorCm(0);
    const afterPrint = () => {
      delete document.body.dataset.slip;
    };
    window.addEventListener('afterprint', afterPrint);
    const onHashChange = () => {
      if (window.location.hash === '#report') setErrorCm(0);
    };
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('afterprint', afterPrint);
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  // Global drag-and-drop on desktop
  useEffect(() => {
    const prevent = (e: DragEvent) => e.preventDefault();
    const onDrop = async (e: DragEvent) => {
      e.preventDefault();
      const f = e.dataTransfer?.files?.[0];
      if (!f) return;
      const bytes = new Uint8Array(await f.slice(0, MAX_INPUT_BYTES + 1).arrayBuffer());
      // Validate quickly; open sheet to show mapping/guards
      setDroppedFile({ name: f.name, bytes });
      setSheetOpen(true);
    };
    window.addEventListener('dragover', prevent);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', prevent);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  const survey = useMemo(() => {
    if (!loaded) return null;
    const opened = openSheet(loaded.sheet, loaded.mapping);
    if (opened.blocked) return null;
    return analyse(opened, { table: tableRule });
  }, [loaded, tableRule]);

  const expFn = useMemo(() => {
    if (!survey || !loaded) return null;
    return prepareExperiment(survey.scored, seedFrom(loaded.fingerprint), { table: tableRule });
  }, [survey, loaded, tableRule]);

  const expState = useMemo(() => (expFn ? expFn(errorCm) : null), [expFn, errorCm]);

  const handleLoadExample = (which: 'kabul' | 'districtG' | 'twoDistricts') => {
    setErrorCm(0);
    setTableRule('age');
    setTitle('');
    setOwnFile(false);
    if (which === 'kabul') void loadKabulExample().then(setLoaded);
    else if (which === 'districtG') void loadDistrictExample(true).then(setLoaded);
    else void loadDistrictExample(false).then(setLoaded);
  };

  if (!loaded || !survey) {
    return (
      <div>
        <Header
          lang={lang}
          current="tool"
          onToggleLang={() => setLang((l) => (l === 'en' ? 'fr' : 'en'))}
          onOpenSurvey={() => setSheetOpen(true)}
        />
        <main class="page-shell">
          <h1>{t.headline.third}</h1>
          <p class="sub-line">{t.sub.kabul}</p>
        </main>
      </div>
    );
  }

  const hasHeights = survey.scored.some((c) => c.cm !== null);
  const hasWeights = survey.scored.some((c) => c.kg !== null);
  const unitKind: 'team' | 'cluster' | null =
    survey.teams.length > 0 ? 'team' : survey.clusters.length > 0 ? 'cluster' : null;

  // Displayed heights come from experiment draw 0 when errorCm > 0, else recorded heights
  const displayHeights: number[] = [];
  const foldedItems: FoldedItem[] = [];
  if (hasHeights) {
    let hIdx = 0;
    for (const c of survey.scored) {
      if (c.cm === null) continue;
      const val = errorCm > 0 && expState ? (expState.heights[hIdx] ?? c.cm) : c.cm;
      hIdx++;
      displayHeights.push(val);
      foldedItems.push({
        row: c.row,
        value: val,
        unitLabel: unitKind === 'team' ? c.team : unitKind === 'cluster' ? clusterName(c) : null,
      });
    }
  } else {
    for (const c of survey.scored) {
      if (c.muacMm === null) continue;
      foldedItems.push({
        row: c.row,
        value: c.muacMm,
        unitLabel: unitKind === 'team' ? c.team : unitKind === 'cluster' ? clusterName(c) : null,
      });
    }
  }

  // Choose the headline by rule on the recorded heights (spec 8.2 S8)
  const recordedHeightDigits = lastDigits(
    survey.scored.map((c) => c.cm),
    'tenth',
  );
  const headline = (() => {
    if (!hasHeights) return t.headline.armOnly;
    if (!recordedHeightDigits) return t.headline.none;
    const share05 = recordedHeightDigits.endIn0or5 / recordedHeightDigits.n;
    const allWhole = recordedHeightDigits.counts[0] === recordedHeightDigits.n;
    if (allWhole) return t.headline.whole;
    if (recordedHeightDigits.score > 20 && share05 > 0.5) return t.headline.half;
    if (recordedHeightDigits.score > 12 && share05 > 1 / 3) return t.headline.third;
    // A mild pile-up is still a pile-up: the page must not say there is none while a team is marked for it below.
    if (digitStory(recordedHeightDigits).roundsTo0or5)
      return fmt(t.headline.percent, { p: Math.round(share05 * 100) });
    return recordedHeightDigits.score > 12 ? t.headline.otherDigits : t.headline.none;
  })();

  const asideRows = survey.opened.excluded.filter((e) => e.reason !== 'blank').length;
  const asideCells = setAside(survey.opened, lang).length - asideRows;
  const clusterCount = new Set(survey.scored.map(clusterName).filter(Boolean)).size;
  const teamCount = new Set(survey.scored.map((c) => c.team).filter(Boolean)).size;
  const dateSpan =
    survey.dates.length > 1
      ? ` · ${fmtDate(survey.dates[0] ?? '', lang)} – ${fmtDate(survey.dates.at(-1) ?? '', lang)}`
      : survey.dates.length === 1
        ? ` · ${fmtDate(survey.dates[0] ?? '', lang)}`
        : '';

  const enoughForRates = (['survey', 'fixed'] as const).every(
    (rule) => (findRate(survey.rates, 'wasting', 'all', rule)?.n ?? 0) >= 30,
  );
  const wastingSurvey =
    errorCm > 0 && expState
      ? expState.wasting.survey
      : (findRate(survey.rates, 'wasting', 'all', 'survey')?.rate ?? null);
  const wastingFixed =
    errorCm > 0 && expState
      ? expState.wasting.fixed
      : (findRate(survey.rates, 'wasting', 'all', 'fixed')?.rate ?? null);

  return (
    <div>
      <a href="#ruler" class="skip-link">
        {t.nav.ruler}
      </a>
      <Header
        lang={lang}
        current="tool"
        onToggleLang={() => setLang((l) => (l === 'en' ? 'fr' : 'en'))}
        keepTab={ownFile}
        onOpenSurvey={() => {
          setDroppedFile(null);
          setSheetOpen(true);
        }}
      />

      <main class="board-shell">
        {hasHeights ? (
          <FullRuler heights={displayHeights} hatched={errorCm > 0} label={t.ruler.fullTitle} />
        ) : (
          <div class="full-ruler-col" aria-hidden="true" />
        )}

        <div class="reading-col" key={loaded.fingerprint + loaded.sheet.name}>
          <nav
            class="section-bar no-print"
            aria-label={lang === 'fr' ? 'Rubriques de l’enquête' : 'Survey sections'}
          >
            <a href="#ruler">
              {errorCm > 0 && <span class="hatched-dot" aria-hidden="true" />}
              {t.nav.ruler}
            </a>
            <a href="#tonight">{t.nav.tonight}</a>
            <a href="#checks">{t.nav.checks}</a>
            <a href="#rates">{t.nav.rates}</a>
            <a href="#report">{t.nav.report}</a>
          </nav>

          <div class="print-only summary-sheet">
            <h1>{title || loaded.name}</h1>
            <p>
              {[
                ...(title ? [loaded.name] : []),
                fmt(t.tonight.childrenCount, { n: fmtInt(survey.scored.length, lang) }),
                ...(clusterCount > 0 ? [fmt(t.sub.clustersN, { n: clusterCount })] : []),
                ...(teamCount > 0 ? [fmt(t.sub.teamsN, { n: teamCount })] : []),
              ].join(' · ')}
              {dateSpan}
            </p>
            <p>
              <strong>
                {t.rates.wasting}, {t.rates.acronyms.all}
              </strong>{' '}
              {(['survey', 'fixed'] as const)
                .map((rule) => {
                  const est = findRate(survey.rates, 'wasting', 'all', rule);
                  const value = !est
                    ? '—'
                    : est.n < 30
                      ? fmt(t.rates.countsOnly, { cases: est.cases, n: est.n })
                      : fmtPct(est.rate * 100, lang);
                  return `${value} (${rule === 'survey' ? t.rates.surveyRule : t.rates.fixedRule})`;
                })
                .join(' · ')}
            </p>
            <p>{t.report.notForClinic}</p>
          </div>
          <section id="ruler" style={{ scrollMarginTop: '56px' }}>
            <div class="headline-block">
              <p class="intro-line no-print">{t.intro}</p>
              <h1>{headline}</h1>
              <p class="sub-line no-print">
                {loaded.isKabulDefault
                  ? t.sub.kabul
                  : fmt(t.sub.custom, {
                      name: loaded.name,
                      n: fmtInt(survey.scored.length, lang),
                      clusters:
                        clusterCount > 0 ? fmt(t.sub.clustersN, { n: clusterCount }) : t.sub.noClusters,
                      teams: teamCount > 0 ? fmt(t.sub.teamsN, { n: teamCount }) : t.sub.noTeams,
                      dates: dateSpan,
                    })}
              </p>
              {asideRows + asideCells > 0 && (
                <div class="sub-actions no-print">
                  <button
                    type="button"
                    class="btn btn-ghost btn-small"
                    style={{ paddingInline: 0, textAlign: 'start' }}
                    aria-expanded={showLeftOut}
                    onClick={() => setShowLeftOut((s) => !s)}
                  >
                    {fmt(t.sub.leftOut, { n: asideRows, m: asideCells })}
                  </button>
                </div>
              )}
              {showLeftOut && (
                <div class="no-print">
                  <SetAsideList opened={survey.opened} lang={lang} />
                </div>
              )}
            </div>

            <FoldedRuler
              items={foldedItems}
              unit={hasHeights ? 'tenth' : 'whole'}
              lang={lang}
              hatched={errorCm > 0}
              unitKind={unitKind}
            />

            <ExperimentRuler
              errorCm={errorCm}
              onChange={setErrorCm}
              wastingSurvey={wastingSurvey}
              wastingFixed={wastingFixed}
              canRun={hasHeights && hasWeights && enoughForRates}
              lang={lang}
            />
          </section>

          <TonightSection
            survey={survey}
            fingerprint={loaded.fingerprint}
            lang={lang}
            onLoadDistrictG={() => handleLoadExample('districtG')}
            onPrintSlip={() => {
              setErrorCm(0);
              document.body.dataset.slip = 'true';
              window.print();
            }}
          />

          <ChecksSection survey={survey} lang={lang} />

          <RatesSection survey={survey} lang={lang} tableRule={tableRule} onTableRuleChange={setTableRule} />

          <ReportSection
            survey={survey}
            fileName={loaded.name}
            fingerprint={loaded.fingerprint}
            repairsLog={loaded.repairsLog}
            title={title}
            onTitle={setTitle}
            lang={lang}
            onBeforePrint={() => {
              delete document.body.dataset.slip;
              setErrorCm(0);
            }}
          />
        </div>
      </main>

      <Footer lang={lang} />

      {sheetOpen && (
        <OpenSurveySheet
          lang={lang}
          initialFile={droppedFile}
          onLoad={(next) => {
            setErrorCm(0);
            setTableRule('age');
            setShowLeftOut(false);
            setTitle('');
            setOwnFile(true);
            setDroppedFile(null);
            setLoaded(next);
            window.scrollTo(0, 0);
          }}
          onLoadExample={handleLoadExample}
          onClose={() => {
            setSheetOpen(false);
            setDroppedFile(null);
          }}
        />
      )}
    </div>
  );
}

const root = document.getElementById('app');
if (root) {
  root.replaceChildren();
  render(<App />, root);
}
