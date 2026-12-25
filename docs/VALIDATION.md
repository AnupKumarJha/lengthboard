# Validation

These checks cover selected calculations and reference datasets. They do not establish field accuracy or validate an uploaded survey. Sources include the [WHO growth tables and tests](https://github.com/WorldHealthOrganization/anthro/tree/b776d8a12b1c97369c748b561159fd2ec4f4db58) and the [SMART plausibility guide](https://smartmethodology.org/wp-content/uploads/2015/11/SMART_Plausibility-Check-2015.pdf). The guide's example on pages 13–14 gives conflicting female counts. The calculation uses 212 girls, consistent with the total of 441 and 229 boys.

## 1. Automated ground-truth checks (114 checks)

The exact same list (`src/proof/checks.ts`) runs in `npm test`, in `npm run proof`, and in the visitor's browser on `/proof`.

| Group                                  |  Checks |   Match | Differs |  Fail | Sources                                                                                       |
| -------------------------------------- | ------: | ------: | ------: | ----: | --------------------------------------------------------------------------------------------- |
| Z-scores and WHO tables                |      29 |      29 |       0 |     0 | WHO `anthro` unit tests; 8 WHO printed z-score PDFs                                           |
| Whole columns from other programs      |       8 |       7 |       1 |     0 | Kabul (`nipnTK` `dist.ex01`), `mwana` (`mfaz.01`, `mfaz.02`), WebR `anthro` (2,000 children)  |
| Last digits, shape and balance         |      24 |      24 |       0 |     0 | `nipnTK` articles (`dp`, `ad`, `sr`, `as`); SMART guide pp. 13–14; WebR `nipnTK` (60 samples) |
| Limits, points and severity bands      |      19 |      19 |       0 |     0 | `nipnTK` (`flag.ex01`); SMART guide pp. 6, 8–9, 17–18, 23; de Onis et al. 2019 Table 1        |
| Severe among all wasted                |      12 |      12 |       0 |     0 | SMART guide p. 25, Table 2                                                                    |
| Rates, cluster intervals and quantiles |      14 |      14 |       0 |     0 | `mwana` (`wfhz.01`); WebR `survey` (200 surveys × 3 domains); NIST Handbook                   |
| Sample size planner                    |       8 |       8 |       0 |     0 | ENA Manual Annex 3, answers to exercises 2.2–2.4 (p. 66) & Annex 2                            |
| **Total**                              | **114** | **113** |   **1** | **0** |                                                                                               |

### Explained difference (`c02`)

Check `c02` compares Lengthboard's 87 cm weight-for-height table rule against the Kabul file's precomputed `whz` column: 822 of 873 match (expected 873). With the 85 cm table rule (`c01`), all 873 of 873 match exactly. This check is kept as a visible difference to show how table-rule choice changes 51 reported z-scores.

## 2. Whole-set comparisons (recorded on 2026-12-24)

These 9 large checks run locally against files that cannot be redistributed under an open-source licence (`npm run proof:official`) or require WebAssembly R (`cd research/oracle && npm ci && npm run oracle`). Only counts and largest differences are recorded in `data/checks/sets.json`:

| Set    | Compared against                                                                       | Result                                                                                                                                                | Notes                                                                      |
| ------ | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `set1` | Official z-scores for 498 children (`igrowup_update`, `mysurvey_z_st.dta`)             | 2,325 / 2,325 equal at 2 decimals (HAZ 471, WAZ 485, WHZ 463, BMIZ 464, MUACZ 442)                                                                    | 4 children aged 60+ months receive no indices here, by design              |
| `set2` | Official prevalence (`mysurvey_prev_st.csv`, 21 groups × 4 indices × 6 cuts × 5 stats) | 2,520 / 2,520 within `2.4e-8`; df 504 / 504                                                                                                           | Exact domain & oedema handling matches R `anthro`                          |
| `set3` | National weighted cluster survey in `mwana` (`anthro.02`, 315 clusters)                | GAM (86, 4.3%, 3.2–5.4, DEFF 1.58), SAM (14, 0.8%, 0.2–1.3), MAM (72, 3.5%, 2.6–4.5), unweighted no-oedema (72, 3.4%, 2.6–4.2) all equal at 1 decimal |                                                                            |
| `set4` | Largest province of `anthro.02` (Nampula)                                              | Cases (53) and rate/interval (5.9%, 4.1–7.8) match; **DEFF 1.51 vs 1.52 printed**                                                                     | Cause unresolved                                                           |
| `set5` | WHO printed weight-for-length & weight-for-height PDF tables (484 rows × 7 SDs)        | 3,388 / 3,388 equal within 0.05 kg                                                                                                                    | Exact half-unit rounding                                                   |
| `set6` | WHO printed age-based PDF tables (360 rows × 7 SDs)                                    | 2,424 / 2,520 equal; 96 differ by 0.1                                                                                                                 | Tables evaluate exact months; day-indexed tables round to whole days       |
| `set7` | 30,000 random children vs R 4.6.0 `anthro` 1.1.0 (WebAssembly)                         | 134,241 / 134,241 equal (`maxDiff = 0`)                                                                                                               | Excludes lying-minus-0.7 binary floor boundary (tested in `c09` unit test) |
| `set8` | 200 random stratified cluster surveys × 3 domains vs R `survey` 4.5                    | 572 compared: rate/SE/DEFF within `1.07e-14`; logit & linear CIs within `5.63e-9`                                                                     |                                                                            |
| `set9` | 60 random samples vs R `nipnTK` 0.2.2                                                  | 60 / 60: digit preference equal (`maxDiff = 0`), skewness & kurtosis within `7.99e-15`                                                                |                                                                            |

## 3. Per-team `Tonight` simulation performance

Run `npm ci` and `npm run simulate` from the repository root. [The script](../scripts/simulate.mjs) uses seed 20261225 and runs 1,000 independent evenings per cell with six equally sized teams. The entries count evenings when at least one test prioritised the affected team. In the first row, any team can trigger the alert.

| Scenario                                            | 20 children per team |    40 |    80 |   150 |
| --------------------------------------------------- | -------------------: | ----: | ----: | ----: |
| No added error                                      |                   38 |    27 |    31 |    28 |
| Round 30% of heights to the nearest half centimetre |                   76 |   310 |   756 |   990 |
| Round 50%                                           |                  499 |   916 | 1,000 | 1,000 |
| Round every height                                  |                1,000 | 1,000 | 1,000 | 1,000 |
| Add independent normal noise with SD 1 to WHZ       |                   15 |    53 |   136 |   380 |

With no added error, at least one “Could be chance” mark appeared on 636, 607, 584 and 323 evenings respectively. Both levels can appear on the same evening. The script samples uniform measurement digits and generates WHZ independently from a normal distribution with mean −0.5 and SD 1. This isolates the tests. Real measurements, scores, teams and successive evenings are correlated. These results cannot predict performance in a field survey or for a different number of teams.

## 4. Blind re-measurement slip

The manager's key uses a [heuristic](../src/core/slip.ts) to suggest which measurement to check. A biological extreme or several simultaneous errors can give the same pattern. Accuracy on field data is unknown. Verify the original form and repeat measurements without sharing the key with the team.

## 5. Mutation spot-check

Two lists of one-line changes were made to a scratch copy, one at a time, to see whether a check breaks. This says the listed lines are guarded. It is not a mutation score for the whole code.

**Against the proof list** (`scripts/proof.mjs`), seven changes, all caught:

- Age ratio expected share `0.85` (`YOUNGER_TO_OLDER` -> `0.90`) -> fails `d15`, `d16`, `d18`
- Length/height day cut-off `731` (`TWO_YEARS` -> `730`) -> fails `z10`, `z12`
- Position correction `0.7` (`LYING_MINUS_STANDING` -> `0.5`) -> fails `z03`, `z07`, `z08`, `z10`, `z13`, `c07`, `c08`
- `DAYS_PER_MONTH` `30.4375` (-> `30.4`) -> fails `z09`, `c03`, `c05`, `c06`
- Digit preference denominator `9N` (-> `10N`) -> fails `d01`, `d02`, `d03`, `d24`
- Changing the fallback for missing age and position from 87 cm to 85 cm breaks z29. The explicit 87 cm comparison in c02 also requires exactly 822 matches to count as the documented difference.
- Moving the lower survey limit down by one z unit breaks l04, l05 and l06.

**Against the test suite** (`npm test`), 26 changes. In an earlier round ten such changes passed unnoticed: the 115 mm cut-off, the 7.5% and p 0.01 point limits, the 15-point band, the stunting limit of 30%, the zero-case bound, the 10,000-child limit, the swapped-sex threshold, the range for centimetre arm readings, and `tonight --until` running backwards. `tests/thresholds.test.ts` now holds both sides of every such edge, and `tests/reader.test.ts` the files behind each reader fault. All 26 are now caught:

| Where              | Changed line                                                                                                                                                                                                                            |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rates              | `z < -2` to `<= -2`; MUAC `< 115` to `<= 115` in the rate and in the referral list; stunting limit 30 to 40; cluster factor `k / (k - 1)` removed; zero-case bound 0.025 to 0.05                                                        |
| Points             | flagged 7.5% to 10%; band 15 to 16; clumping 0.01 to 0.02                                                                                                                                                                               |
| Tonight            | adjusted p 0.05 to 0.5; plain p 0.05 to 0.1; fewest children 20 to 5; "rounds to 0 or 5" always true                                                                                                                                    |
| Guards             | swapped sexes 0.5 to 5; duplicates 5% to 50%; impossible scores 20% to 25%; lost cells 5% to 10% and three to one; cm range of arm readings 8 to 12 and mixed-unit range 35 to 14; grams from 500 to 9,000; highest weight 60 to 120 kg |
| Scores and planner | nine-month condition to six; small population 10,000 to 1,000                                                                                                                                                                           |
| Command line       | `--until` reversed; `zscore` referral at 115 to 110 mm                                                                                                                                                                                  |

## 6. Browser regression test

After building, serve `dist` on localhost with clean URLs. Run `node scripts/browser-check.mjs http://127.0.0.1:PORT/` with Chrome and `playwright-core` available, replacing PORT with the local port. An optional second argument supplies the module path. The script reloads offline, checks keyboard focus, repairs mixed units, types a decimal comma into the planner, checks that a user's file keeps its tab, that the marks on the experiment ruler name their source while that file is open, that a marked team without children on the chosen evening is told so with the date, that every page links to the source code, that the typed title and every count of the digit ruler stay on the printed page, and runs the browser proof list in English and French.

## 7. Published figures that are shown but not computed

The experiment ruler carries three marks: 0.06, 0.59 and 2.98 cm. They are the smallest, the mean and the largest interobserver technical error of measurement for length or height among 21 teams of trainees at 7 sites in Ethiopia (Moss et al. 2020, [Table 2](https://doi.org/10.1093/cdn/nzaa139), CC BY 4.0). `tests/sources.test.ts` holds the 21 published values and works the three marks out again. They describe those teams in a training exercise. They are not a standard and say nothing about the teams of an opened survey.

## 8. Where the evidence is thin

- The SMART plausibility guide's demonstration survey exists only as printed numbers; its raw `.as` file is not public, so no single file is checked end-to-end from raw spreadsheet to ENA's printed total score.
- ENA's exact skewness and kurtosis estimator, and its handling of index of dispersion below 1, are not publicly documented.
- The 33-cluster count behind checks `l17`–`l18` is inferred (it is the value consistent with all six printed dispersion/p-value pairs on p. 23 of the SMART guide).
- The WHO/UNICEF 2019 anthropometric data-quality report itself could not be downloaded during development; the seven-item view without points is implemented from its summary annex in the WHO Anthro Survey Analyser quick guide (pp. 63–64).
- The swapped-sex guard threshold (`e > 0.5`, `n >= 150`) has no independent accuracy estimate. Confirm the coding with the questionnaire.
- The limits that turn a typing slip into a missing value, and the 5% of a column above which the analysis stops, are our choice.
- The `Tonight` Holm-adjusted rule is our own design; its operating characteristics come from simulation rather than field use.
- No nutrition epidemiologist has reviewed this work yet.
