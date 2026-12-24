# Provenance

This document records plainly how Lengthboard was created, what was checked by machines, and what has not yet been reviewed by humans.

## Authorship

- **Maintainer:** Anup Kumar Jha.
- **Code and text generation:** The code, tests, scripts, documentation, and French translation were written by AI coding assistants (**Claude from Anthropic**, **Gemini from Google** and **OpenAI Codex**) under the maintainer's direction in December 2026.
- **External data:** WHO growth tables (`data/growth/`) and open example/check datasets (`data/examples/`, `data/checks/*.csv`) come unmodified from published open-source R packages (`anthro`, `nipnTK`, `mwana`), documented with URLs, licences, and SHA-256 checksums in [data/SOURCES.md](../data/SOURCES.md).

## What was machine-checked

- **114 automated ground-truth checks** (`src/proof/checks.ts`) run identically in CI (`npm run verify`), in Vitest, and in the browser on the `/proof` page: 113 match published values within stated tolerances, 1 (`c02`) is an intentional demonstration of how switching the weight-for-height table rule from 85 cm to 87 cm changes 51 Kabul scores, and 0 fail.
- **9 whole-set comparisons** (`data/checks/sets.json`), including R 4.6.0 WebAssembly oracle runs against `anthro` 1.1.0 (30,000 random children), `survey` 4.5 (200 stratified cluster surveys across 3 domains), and `nipnTK` 0.2.2 (60 samples), plus hash-verified comparisons against official Stata/WHO reference outputs and 12 WHO printed z-score table PDFs.
- **Property-based tests** (`tests/properties.test.ts`), **ugly-input spreadsheet tests** (`tests/ugly.test.ts`), **CLI acceptance tests** (`tests/core.test.ts`), **offline service worker checks**, **WCAG 2.2 AA accessibility audits** (light and dark, phone and desktop), and **static privacy/hygiene scans**.

## What has NOT been reviewed yet

- **No domain expert** (nutrition epidemiologist, SMART survey manager, or public-health statistician) has reviewed this codebase, its guards, its Tonight heuristics, or its clinical warning text.
- **No native French-speaking nutrition professional** has reviewed the French interface or CLI translation; all French text is machine-drafted.
- **No field survey** has used Lengthboard yet.

If you work in child nutrition surveys and spot an error in any formula, wording, or safeguard, please open an issue using `.github/ISSUE_TEMPLATE/wrong-result.yml`.
