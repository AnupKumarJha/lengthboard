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
import { GROUPS_FR, setRows, THIN } from './proof-text.ts';

function ProofPage() {
  const [lang, setLang] = useState<Lang>(loadLang);
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<{ r: Result; g: Group }[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);

  const t = dicts[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = dicts[lang].docTitle.proof;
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

  /** Numbers with a decimal comma in French, and yes or no instead of true or false. */
  const show = (v: unknown): string =>
    lang === 'fr' && typeof v === 'number'
      ? String(v).replace('.', ',')
      : typeof v === 'boolean'
        ? ({ en: ['no', 'yes'], fr: ['non', 'oui'] }[lang][Number(v)] ?? '')
        : String(v);
  const colon = lang === 'fr' ? '\u00a0:' : ':';

  const grouped = groups.map((g) => ({
    group: g,
    words: (lang === 'fr' && GROUPS_FR[g.id]) || g,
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

        {grouped.map(({ group, words, items }) => (
          <section key={group.id} style={{ marginBlockStart: '32px' }}>
            <h2>
              {words.title}{' '}
              <span class="num" style={{ fontSize: '17px', color: 'var(--ink-2)', fontWeight: 400 }}>
                ({items.length}/{group.checks.length})
              </span>
            </h2>
            <p style={{ color: 'var(--ink-2)', marginBlock: '0 12px', fontSize: '15px' }}>{words.about}</p>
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
                    <div lang="en">{r.check.claim}</div>
                    <div
                      class="num"
                      style={{ fontSize: '14px', color: 'var(--ink-2)', marginBlockStart: '2px' }}
                    >
                      {t.proof.expected}
                      {colon} <strong>{show(r.check.expected)}</strong>
                      {r.check.unit ? ` ${r.check.unit}` : ''} · {t.proof.actual}
                      {colon} <strong>{r.error ? r.error : show(r.actual)}</strong>
                      {r.check.tolerance ? ` (±${show(r.check.tolerance)})` : ''}
                    </div>
                    {r.check.knownDifference && (
                      <div
                        lang="en"
                        style={{ fontSize: '14px', color: 'var(--wood-dark)', marginBlockStart: '2px' }}
                      >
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
                  <th>{t.proof.colSet}</th>
                  <th>{t.proof.colComparison}</th>
                  <th>{t.proof.colResult}</th>
                </tr>
              </thead>
              <tbody>
                {setRows(lang).map((row) => (
                  <tr key={row.id}>
                    <td class="num">{row.id}</td>
                    <td>{row.what}</td>
                    <td class="num">{row.result}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section style={{ marginBlockStart: '40px' }}>
          <h2>{t.proof.thinTitle}</h2>
          <ul style={{ paddingInlineStart: '20px', fontSize: '15px', color: 'var(--ink-2)' }}>
            {THIN[lang].map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      </main>
      <Footer lang={lang} />
    </div>
  );
}

const root = document.getElementById('app');
if (root) render(<ProofPage />, root);
