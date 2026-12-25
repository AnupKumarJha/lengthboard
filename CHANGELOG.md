# Changelog

All notable changes to Lengthboard are documented in this file.

## 0.1.0 — 2026-12-25

Initial release.

- Pure TypeScript core (`src/core/`) with lossless packed WHO 2006 Child Growth Standards LMS tables (HAZ, WAZ, WHZ, BMIZ, MUACZ), position adjustments, and both WHO fixed and SMART survey-average limits.
- Spreadsheet reader for CSV, TSV, pasted cells, and ECMA-376 `.xlsx` workbooks with column auto-mapping and 20 data-integrity guards (`G01`–`G20`). Mixed units, unclear dates and unknown codes block results until settled; every row left out and every cell counted as missing is listed with its reason. Recognises the column names of ENA for SMART and WHO Anthro.
- SMART ten-criterion plausibility check alongside the WHO/UNICEF seven-view summary without points, plus the SMART severe-wasting blind-spot warning.
- `Tonight` per-team and per-cluster evening monitoring with Holm-adjusted screening, the evening alone beside the count since the first day, plain 0/5 counts for teams under 20 children, evening date slider, referral-first warning for MUAC < 115 mm or oedema, and printable blind re-measurement slip and manager key.
- Cluster- and strata-adjusted prevalence with logit (default) and linear (opt-in) 95% intervals, design effect, table-rule sensitivity line, and MUAC tape visual.
- Interactive measuring-board ruler with folding animation and synthetic measurement-error experiment, with three marks from a published training study (Moss et al. 2020).
- Sample-size planner reproducing ENA Manual nutrition, small-camp, mortality, and household worked examples.
- Offline-capable web interface in English and machine-drafted French, printable A4 black-and-white report, CSV/JSON exports, and Node 20+ CLI (`check`, `tonight`, `slip`, `map`, `zscore`, `samplesize`, `batch`), with `--accept` to settle a question the file raises.
- Links on every page to the source code, the licence text (kept offline), the provenance statement, the limits and the issue tracker.
- 114 automated ground-truth proof checks (113 match, 1 documented difference `c02`, 0 fail) runnable in CI and in the browser on `/proof`, plus 9 recorded whole-set comparisons.
