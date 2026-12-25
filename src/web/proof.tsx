// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Browser Proof page (/proof).
 * Runs the exact same 114 checks from `src/proof/checks.ts` as `npm test` and `npm run proof`,
 * streams results onto the wooden edge, and writes `document.documentElement.dataset.proof`
 * when the run completes.
 */
import './styles/fonts.ts';
import './styles/board.css';
import { render } from 'preact';
import { useCallback, useEffect, useState } from 'preact/hooks';
import { dicts, fmt, type Lang, loadLang, saveLang } from '../i18n/index.ts';
import { groups, wholeSets } from '../proof/checks.ts';
import { type Group, type Result, runAll, type Summary, summarise } from '../proof/harness.ts';
import { Footer } from './components/Footer.tsx';
import { Header } from './components/Header.tsx';

function ProofPage() {
  const [lang, setLang] = useState<Lang>(loadLang);
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<{ r: Result; g: Group }[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);

  const t = dicts[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    saveLang(lang);
  }, [lang]);

  const execute = useCallback(async () => {
    setRunning(true);
    setResults([]);
    setSummary(null);
    delete document.documentElement.dataset.proof;
    const collected: { r: Result; g: Group }[] = [];
    const all = await runAll(groups, (r, g) => {
      collected.push({ r, g });
      setResults([...collected]);
    });
    const s = summarise(all);
    setSummary(s);
    setRunning(false);
    document.documentElement.dataset.proof = JSON.stringify({
      total: s.total,
      match: s.match,
      differs: s.differs,
      fail: s.fail + s.error,
    });
  }, []);

  useEffect(() => {
    void execute();
  }, [execute]);

  const verdictLabel = (v: Result['verdict']) =>
    v === 'match'
      ? t.proof.verdicts.match
      : v === 'differs'
        ? t.proof.verdicts.differs
        : v === 'error'
          ? t.proof.verdicts.error
          : t.proof.verdicts.fail;

  const grouped = groups.map((g) => ({
    group: g,
    items: results.filter((x) => x.g.id === g.id).map((x) => x.r),
  }));

  return (
    <div>
      <Header lang={lang} current="proof" onToggleLang={() => setLang((l) => (l === 'en' ? 'fr' : 'en'))} />
      <main class="page-shell">
        <h1>{t.proof.title}</h1>
        <p class="sub-line">{t.proof.subtitle}</p>
        {t.proof.englishNote && (
          <p style={{ fontSize: '15px', color: 'var(--ink-2)' }}>{t.proof.englishNote}</p>
        )}

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '16px',
            marginBlock: '18px',
          }}
        >
          <button type="button" class="btn" disabled={running} onClick={() => void execute()}>
            {running ? t.proof.running : t.proof.runBtn}
          </button>
          <output aria-live="polite" class="num" style={{ fontWeight: 600, fontSize: '18px' }}>
            {summary
              ? fmt(t.proof.summary, {
                  total: summary.total,
                  match: summary.match,
                  differs: summary.differs,
                  mismatch: summary.fail + summary.error,
                })
              : `${results.length} / 114`}
          </output>
        </div>

        {grouped.map(({ group, items }) => (
          <section key={group.id} style={{ marginBlockStart: '32px' }}>
            <h2>
              {group.title}{' '}
              <span class="num" style={{ fontSize: '17px', color: 'var(--ink-2)', fontWeight: 400 }}>
                ({items.length}/{group.checks.length})
              </span>
            </h2>
            <p style={{ color: 'var(--ink-2)', marginBlock: '0 12px', fontSize: '15px' }}>{group.about}</p>
            <div class="edge-list">
              {items.map((r) => (
                <div key={r.check.id} class="edge-row">
                  <div class="edge-left">
                    <span
                      class={
                        r.verdict === 'match'
                          ? 'num'
                          : r.verdict === 'differs'
                            ? 'flag-badge flag-maybe'
                            : 'flag-badge flag-first'
                      }
                      style={{ fontSize: '13px' }}
                    >
                      {verdictLabel(r.verdict)}
                    </span>
                    <div style={{ fontSize: '13px', color: 'var(--ink-2)', fontWeight: 400 }}>
                      {r.check.id}
                    </div>
                  </div>
                  <div class="edge-right">
                    <div>{r.check.claim}</div>
                    <div
                      class="num"
                      style={{ fontSize: '14px', color: 'var(--ink-2)', marginBlockStart: '2px' }}
                    >
                      {t.proof.expected}: <strong>{String(r.check.expected)}</strong>
                      {r.check.unit ? ` ${r.check.unit}` : ''} · {t.proof.actual}:{' '}
                      <strong>{r.error ? r.error : String(r.actual)}</strong>
                      {r.check.tolerance ? ` (±${r.check.tolerance})` : ''}
                    </div>
                    {r.check.knownDifference && (
                      <div style={{ fontSize: '14px', color: 'var(--wood-dark)', marginBlockStart: '2px' }}>
                        {r.check.knownDifference}
                      </div>
                    )}
                    <div style={{ fontSize: '13px', color: 'var(--ink-2)', marginBlockStart: '2px' }}>
                      <a href={r.check.source.url} rel="noreferrer" target="_blank">
                        {r.check.source.title}
                      </a>{' '}
                      — {r.check.source.where}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}

        <section style={{ marginBlockStart: '48px' }}>
          <h2>{t.proof.setsTitle}</h2>
          <p style={{ color: 'var(--ink-2)', fontSize: '15px' }}>
            {t.proof.setsNote} ({wholeSets.officialDate} · {wholeSets.oracleVersions})
          </p>
          <div
            class="table-scroll"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable table must be keyboard-focusable
            tabIndex={0}
          >
            <table class="data-table">
              <thead>
                <tr>
                  <th>Set</th>
                  <th>Comparison</th>
                  <th>Recorded result</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td class="num">set1</td>
                  <td>Official z-scores (498 children, 5 indices)</td>
                  <td class="num">
                    {wholeSets.sets.set1.equal} / {wholeSets.sets.set1.compared} equal (max diff{' '}
                    {wholeSets.sets.set1.maxDiff}; {wholeSets.sets.set1.over60Excluded} aged 60+ mo excluded)
                  </td>
                </tr>
                <tr>
                  <td class="num">set2</td>
                  <td>Official prevalence (21 groups × 4 indices × 6 cuts × 5 stats)</td>
                  <td class="num">
                    {wholeSets.sets.set2.equal} / {wholeSets.sets.set2.compared} within{' '}
                    {wholeSets.sets.set2.maxDiff}; df {wholeSets.sets.set2.dfMatched} /{' '}
                    {wholeSets.sets.set2.dfTotal}
                  </td>
                </tr>
                <tr>
                  <td class="num">set3</td>
                  <td>National weighted cluster survey (mwana anthro.02, 315 clusters)</td>
                  <td class="num">
                    GAM {wholeSets.sets.set3.gamCases}, SAM {wholeSets.sets.set3.samCases}, MAM{' '}
                    {wholeSets.sets.set3.mamCases} — all equal at 1 decimal
                  </td>
                </tr>
                <tr>
                  <td class="num">set4</td>
                  <td>Largest province of anthro.02 (Nampula)</td>
                  <td class="num">
                    {wholeSets.sets.set4.cases} cases, rate &amp; range match; DEFF{' '}
                    {wholeSets.sets.set4.deffOurs} vs {wholeSets.sets.set4.deffPublished} printed
                  </td>
                </tr>
                <tr>
                  <td class="num">set5</td>
                  <td>WHO printed weight-for-length &amp; weight-for-height PDF tables</td>
                  <td class="num">
                    {wholeSets.sets.set5.equal} / {wholeSets.sets.set5.compared} cells equal within 0.05 kg
                  </td>
                </tr>
                <tr>
                  <td class="num">set6</td>
                  <td>WHO printed age-based PDF tables</td>
                  <td class="num">
                    {wholeSets.sets.set6.equal} / {wholeSets.sets.set6.compared} equal;{' '}
                    {wholeSets.sets.set6.differByPointOne} differ by 0.1 (exact months vs whole days)
                  </td>
                </tr>
                <tr>
                  <td class="num">set7</td>
                  <td>30,000 random children vs R anthro 1.1.0 (WebAssembly)</td>
                  <td class="num">
                    {wholeSets.sets.set7.equal} / {wholeSets.sets.set7.compared} scores equal (max diff{' '}
                    {wholeSets.sets.set7.maxDiff})
                  </td>
                </tr>
                <tr>
                  <td class="num">set8</td>
                  <td>200 random stratified cluster surveys × 3 domains vs R survey 4.5</td>
                  <td class="num">
                    {wholeSets.sets.set8.compared} estimates: rate/SE/DEFF within{' '}
                    {wholeSets.sets.set8.maxRateSeDeffDiff}; CIs within {wholeSets.sets.set8.maxIntervalDiff}
                  </td>
                </tr>
                <tr>
                  <td class="num">set9</td>
                  <td>60 random samples vs R nipnTK 0.2.2</td>
                  <td class="num">
                    {wholeSets.sets.set9.compared} / 60: DPS diff {wholeSets.sets.set9.maxDpsDiff}; skew/kurt
                    within {wholeSets.sets.set9.maxShapeDiff}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section style={{ marginBlockStart: '40px' }}>
          <h2>{t.proof.thinTitle}</h2>
          <ul style={{ paddingInlineStart: '20px', fontSize: '15px', color: 'var(--ink-2)' }}>
            <li>
              The SMART guide demonstration survey exists only as printed numbers; its raw file is not public.
            </li>
            <li>
              ENA&apos;s exact skewness/kurtosis estimator and handling of index of dispersion below 1 are
              undocumented.
            </li>
            <li>
              The 33-cluster count behind checks l17–l18 is inferred from the six printed dispersion/p-value
              pairs.
            </li>
            <li>
              The WHO/UNICEF 2019 report was implemented from its summary annex in the WHO Anthro Survey
              Analyser quick guide.
            </li>
            <li>
              The swapped-sex guard threshold (e &gt; 0.5, at least 150 children) has no independent accuracy
              estimate. Check the original coding.
            </li>
            <li>
              The Tonight Holm-adjusted rule is ours; its error rates come from simulation, not field use.
            </li>
            <li>No nutrition epidemiologist has reviewed this codebase yet.</li>
          </ul>
        </section>
      </main>
      <Footer lang={lang} />
    </div>
  );
}

const root = document.getElementById('app');
if (root) render(<ProofPage />, root);
