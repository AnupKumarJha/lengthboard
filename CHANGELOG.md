# Changelog

All notable changes to Lengthboard are documented in this file.

## 0.1.0 — 2026-12-24

Initial release.

- Pure TypeScript core (`src/core/`) with lossless packed WHO 2006 Child Growth Standards LMS tables (HAZ, WAZ, WHZ, BMIZ, MUACZ), position adjustments, and both WHO fixed and SMART survey-average limits.
- Spreadsheet reader for CSV, TSV, pasted cells, and ECMA-376 `.xlsx` workbooks with column auto-mapping and 18 data-integrity guards (`G01`–`G18`) that block results until unit, date, or coding doubts are settled.
- SMART ten-criterion plausibility check alongside the WHO/UNICEF seven-view summary without points, plus the SMART severe-wasting blind-spot warning.
- `Tonight` per-team and per-cluster evening monitoring with Holm-adjusted screening, evening date slider, referral-first warning for MUAC < 115 mm or oedema, and printable blind re-measurement slip and manager key.
- Cluster- and strata-adjusted prevalence with logit (default) and linear (opt-in) 95% intervals, design effect, table-rule sensitivity line, and MUAC tape visual.
- Interactive measuring-board ruler with folding animation and synthetic measurement-error experiment.
- Sample-size planner reproducing ENA Manual nutrition, small-camp, mortality, and household worked examples.
- Offline-capable web interface in English and machine-drafted French, printable A4 black-and-white report, CSV/JSON exports, and Node 20+ CLI (`check`, `tonight`, `slip`, `map`, `zscore`, `samplesize`, `batch`).
- 113 automated ground-truth proof checks (112 match, 1 documented difference `c02`, 0 fail) runnable in CI and in the browser on `/proof`, plus 9 recorded whole-set comparisons.
