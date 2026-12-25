# Architecture

Lengthboard is a static web application, a zero-runtime-server JavaScript library, and a Node 20+ command-line tool built around one pure calculation core.

## Design principles

1. **Pure core (`src/core/`):** No DOM, no network calls, no system clock, and no hidden randomness. Randomness enters explicitly as an integer seed (`mulberry32`), and dates enter as `YYYY-MM-DD` strings. Any other JavaScript or TypeScript project can import `src/core/` directly.
2. **Single gate to results (`analyse()`):** Every file passes through `readFile()` -> `guessMapping()` -> `openSheet()` -> `analyse()`. If any stop-level guard (G01–G20) fires, `opened.blocked` is `true` and `analyse()` throws `BlockedError`. Neither the site nor the CLI can display partial prevalence numbers while a column or unit doubt remains unresolved.
3. **One proof list everywhere (`src/proof/checks.ts`):** The exact same 114 checks run in Vitest (`npm test`), on the command line (`npm run proof`), and in a visitor's browser (`/proof`).
4. **Offline and private by construction:** All WHO LMS tables, fonts (`@fontsource/barlow`, `@fontsource/barlow-semi-condensed`), and example datasets ship inside the static build. `scripts/service-worker.mjs` hashes and caches every built asset into `dist/sw.js` so the site works without a network connection after the first visit. No user row is ever sent over the network or stored in `localStorage`.

## Module map

```
src/
  core/
    types.ts             Shared types (Child, Scored, ZScores, LimitRule, TableRule)
    tables.generated.ts  Lossless second-difference pack of 6 WHO LMS tables (~7 KB gzip)
    tables.ts            Lazy Float64Array unpacker for LMS curves
    zscore.ts            Restricted LMS z-scores, 0.7 cm position adjustment, exact tenths lookup, round-to-even
    stats.ts             Lanczos log-gamma, incomplete gamma/beta, chi2, normal, Student t, binomial, Holm, moments
    digits.ts            Last-digit counts, digit preference score, simultaneous 95% binomial chance band, even-only tape
    limits.ts            WHO fixed limits, SMART survey-average limits, blind-spot detector
    checks.ts            SMART ten checks with points + WHO/UNICEF seven views without points
    survey.ts            Taylor linearisation for stratified cluster ratio estimates, logit & linear CIs, DEFF
    rates.ts             Wasting (WHZ & MUAC), stunting, underweight by severity + de Onis 2019 thresholds
    tonight.ts           Per-team and per-cluster evening monitoring with Holm adjustment across 6 tests
    slip.ts              Seeded blind re-measurement slip (flagged + 10% of the rest pooled, at least one per cluster where available) and manager key
    experiment.ts        Precomputed typed-array height-error simulator for interactive ruler dragging
    samplesize.ts        ENA manual nutrition, small-camp, mortality, and household sample-size formulas
    sha256.ts            Pure FIPS 180-4 SHA-256 for input file fingerprints and deterministic seeds
    random.ts            mulberry32 PRNG, Box-Muller normal draws, Fisher-Yates shuffle
    read/
      sheet.ts           Sheet representation and ReadError
      csv.ts             UTF-8 / Windows-1252 / UTF-16 decoder, RFC 4180 parser, delimiter detector
      xlsx.ts            Minimal ECMA-376 reader on fflate (shared strings, inline strings, 1900/1904 dates, merged cells)
      file.ts            Magic-byte dispatcher (refuses .xls/locked OLE2 and PDFs)
      mapping.ts         Header detection, multilingual aliases, non-ASCII digits, guards G01-G20, applyRepair, openSheet
      cells.ts           Plain limits, and the words for every row left out and every cell counted as missing
      dates.ts, words.ts Dates as people type them; text and digits from any keyboard
    report.ts            analyse(), BlockedError, table-rule sensitivity, safe CSV exports
    index.ts             Public library entry point
  data/                  Packed TS string modules for Kabul, Two districts, and check CSVs
  proof/
    harness.ts           Check runner, summary, structural linter
    invented.ts          Deterministic inputs shared with research/oracle/
    checks.ts            114 ground-truth checks + recorded whole-set summary import
  i18n/                  Strict typed English and French dictionaries, one sentence per guard, number and date formats
  cli/
    main.ts              Node CLI (check, tonight, slip, map, zscore, samplesize, batch)
    notes.ts             What the CLI says around the numbers: doubts, rows left out, next steps
  web/
    components/          Measuring-board ruler, folded ruler, sliding foot-piece, checks, rates, slip, print preview
    pages/               Main tool (/), Planner (/planner), Method (/method), Proof (/proof), 404
```

## Build outputs

- `lib/index.js` + `lib/*.d.ts`: ESM library bundle (platform-neutral) and TypeScript declarations.
- `bin/cli.js`: Executable Node 20+ CLI bundled with `esbuild`.
- `dist/`: Static multi-page Vite build (`index.html`, `planner.html`, `method.html`, `proof.html`, `404.html`, `sw.js`, `icon.svg`, `preview.png`).
