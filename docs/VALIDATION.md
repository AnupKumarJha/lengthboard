# Validation

Every calculation in Lengthboard is checked against published numbers, independent R packages, and WHO reference tables. Nothing is claimed that cannot be re-run.

## 1. Automated ground-truth checks (113 checks)

The exact same list (`src/proof/checks.ts`) runs in `npm test`, in `npm run proof`, and in the visitor's browser on `/proof`.

| Group                                  |  Checks |   Match | Differs |  Fail | Sources                                                                                       |
| -------------------------------------- | ------: | ------: | ------: | ----: | --------------------------------------------------------------------------------------------- |
| Z-scores and WHO tables                |      28 |      28 |       0 |     0 | WHO `anthro` unit tests; 8 WHO printed z-score PDFs                                           |
| Whole columns from other programs      |       8 |       7 |       1 |     0 | Kabul (`nipnTK` `dist.ex01`), `mwana` (`mfaz.01`, `mfaz.02`), WebR `anthro` (2,000 children)  |
| Last digits, shape and balance         |      24 |      24 |       0 |     0 | `nipnTK` articles (`dp`, `ad`, `sr`, `as`); SMART guide pp. 13–14; WebR `nipnTK` (60 samples) |
| Limits, points and severity bands      |      19 |      19 |       0 |     0 | `nipnTK` (`flag.ex01`); SMART guide pp. 6, 8–9, 17–18, 23; de Onis et al. 2019 Table 1        |
| Severe among all wasted                |      12 |      12 |       0 |     0 | SMART guide p. 25, Table 2                                                                    |
| Rates, cluster intervals and quantiles |      14 |      14 |       0 |     0 | `mwana` (`wfhz.01`); WebR `survey` (200 surveys × 3 domains); NIST Handbook                   |
| Sample size planner                    |       8 |       8 |       0 |     0 | ENA Manual Examples 2.2–2.4 & Annex 2 (printed pp. 64–66)                                     |
| **Total**                              | **113** | **112** |   **1** | **0** |                                                                                               |

### Explained difference (`c02`)

Check `c02` compares Lengthboard's 87 cm weight-for-height table rule against the Kabul file's precomputed `whz` column: 822 of 873 match (expected 873). With the 85 cm table rule (`c01`), all 873 of 873 match exactly. This check is kept as a visible difference to show how table-rule choice shifts 51 children between 85 and 87 cm.

## 2. Whole-set comparisons (recorded on 2026-12-24)

These 9 large checks run locally against files that cannot be redistributed under an open-source licence (`npm run proof:official`) or require WebAssembly R (`cd research/oracle && npm run oracle`). Only counts and largest differences are recorded in `data/checks/sets.json`:

| Set    | Compared against                                                                       | Result                                                                                                                                                | Notes                                                                      |
| ------ | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `set1` | Official z-scores for 498 children (`igrowup_update`, `mysurvey_z_st.dta`)             | 2,325 / 2,325 equal at 2 decimals (HAZ 471, WAZ 485, WHZ 463, BMIZ 464, MUACZ 442)                                                                    | 4 children aged 60+ months receive no indices here, by design              |
| `set2` | Official prevalence (`mysurvey_prev_st.csv`, 21 groups × 4 indices × 6 cuts × 5 stats) | 2,520 / 2,520 within `2.4e-8`; df 504 / 504                                                                                                           | Exact domain & oedema handling matches R `anthro`                          |
| `set3` | National weighted cluster survey in `mwana` (`anthro.02`, 315 clusters)                | GAM (86, 4.3%, 3.2–5.4, DEFF 1.58), SAM (14, 0.8%, 0.2–1.3), MAM (72, 3.5%, 2.6–4.5), unweighted no-oedema (72, 3.4%, 2.6–4.2) all equal at 1 decimal |                                                                            |
| `set4` | Largest province of `anthro.02` (Nampula)                                              | Cases (53) and rate/interval (5.9%, 4.1–7.8) match; **DEFF 1.51 vs 1.52 printed**                                                                     | Reported openly; likely finite-population DEFF convention                  |
| `set5` | WHO printed weight-for-length & weight-for-height PDF tables (484 rows × 7 SDs)        | 3,388 / 3,388 equal within 0.05 kg                                                                                                                    | Exact half-unit rounding                                                   |
| `set6` | WHO printed age-based PDF tables (360 rows × 7 SDs)                                    | 2,424 / 2,520 equal; 96 differ by 0.1                                                                                                                 | Tables evaluate exact months; day-indexed tables round to whole days       |
| `set7` | 30,000 random children vs R 4.6.0 `anthro` 1.1.0 (WebAssembly)                         | 134,241 / 134,241 equal (`maxDiff = 0`)                                                                                                               | Excludes lying-minus-0.7 binary floor boundary (tested in `c09` unit test) |
| `set8` | 200 random stratified cluster surveys × 3 domains vs R `survey` 4.5                    | 572 compared: rate/SE/DEFF within `1.07e-14`; logit & linear CIs within `5.63e-9`                                                                     |                                                                            |
| `set9` | 60 random samples vs R `nipnTK` 0.2.2                                                  | 60 / 60: digit preference equal (`maxDiff = 0`), skewness & kurtosis within `7.99e-15`                                                                |                                                                            |

## 3. Per-team `Tonight` simulation performance

In simulation (6 teams, one team exhibiting a measurement defect):

| Defect in one team                                  | 20 children | 40 children | 80 children | 150 children |
| --------------------------------------------------- | ----------: | ----------: | ----------: | -----------: |
| Rounds 30% of heights to 0/5                        |          7% |         32% |         78% |          99% |
| Rounds 50% of heights to 0/5                        |         46% |         89% |        100% |         100% |
| Rounds 100% of heights to 0/5                       |        100% |        100% |        100% |         100% |
| Careless measuring (+1 z extra spread, no rounding) |          2% |          5% |         14% |          38% |

False alarms with no defective team: 2.6–3.7% of evenings raise a "Look here first" flag across 4–10 teams (4.0–4.9% across clusters). Unadjusted "Could be chance" marks appear on 30–80% of quiet evenings and are labelled accordingly.

## 4. Blind slip suspect-measurement detector

Tested on 13,616 injected single-measurement errors (10 cm, 5 cm, swapped digits, 1-year age slip) that crossed plausibility limits: named a single measurement in 11,331 cases (97.0% accurate) and stayed "not clear" in 2,285. On real Kabul data, 35 of 88 flagged children stay "not clear" because field errors often involve multiple fields or real biological extremes.

## 5. Mutation spot-check

Six single-constant mutations were run against the compiled library (`scripts/proof.mjs`):

- Age ratio expected share `0.85` (`YOUNGER_TO_OLDER` -> `0.90`) -> fails `d15`, `d16`, `d18`
- Length/height day cut-off `731` (`TWO_YEARS` -> `730`) -> fails `z10`, `z12`
- Position correction `0.7` (`LYING_MINUS_STANDING` -> `0.5`) -> fails `z03`, `z07`, `z08`, `z10`, `z13`, `c07`, `c08`
- `DAYS_PER_MONTH` `30.4375` (-> `30.4`) -> fails `z09`, `c03`, `c05`, `c06`
- Digit preference denominator `9N` (-> `10N`) -> fails `d01`, `d02`, `d03`, `d24`
- Weight-for-height 87 cm fallback (`cm < 87` when both age and position are missing): `c02` passes `{ table: 87 }` explicitly (`822` vs `873` under `85`), while the ageless/positionless fallback itself is not directly exercised by the 113 published checks and is covered by unit tests.

## 6. Where the evidence is thin

- The SMART plausibility guide's demonstration survey exists only as printed numbers; its raw `.as` file is not public, so no single file is checked end-to-end from raw spreadsheet to ENA's printed total score.
- ENA's exact skewness and kurtosis estimator, and its handling of index of dispersion below 1, are not publicly documented.
- The 33-cluster count behind checks `l17`–`l18` is inferred (it is the value consistent with all six printed dispersion/p-value pairs on p. 23 of the SMART guide).
- The WHO/UNICEF 2019 anthropometric data-quality report itself could not be downloaded during development; the seven-item view without points is implemented from its summary annex in the WHO Anthro Survey Analyser quick guide (pp. 63–64).
- The swapped-sex guard threshold (`e > 0.5`, `n >= 150`) was chosen on the same 45 open surveys on which it showed 0 false alarms and 0 misses.
- The `Tonight` Holm-adjusted rule is our own design; its operating characteristics come from simulation rather than field use.
- No nutrition epidemiologist has reviewed this work yet.
