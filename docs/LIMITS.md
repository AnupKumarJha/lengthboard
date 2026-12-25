# Limits and intended misuse prevention

Lengthboard is a data-quality and survey-analysis tool for **population-level anthropometric surveys of children aged 0 to 59 months**. It is an independent project and is not made, approved, or endorsed by WHO, UNICEF, the SMART Initiative, or the authors of ENA.

## What Lengthboard must NOT be used for

1. **Diagnosing or treating an individual child.** Clinical admission to therapeutic or supplementary feeding programs must follow national nutrition protocols and clinical examination by trained health staff. The referral reminder covers included rows with a low arm measurement or recorded bilateral pitting oedema. It cannot identify all children needing assessment. Review excluded rows and missing values separately. Follow local referral protocols even when no reminder appears.
2. **Children aged 60 months or older, or adults.** WHO Child Growth Standards stop at 1,826 days (60 months). Children aged 60 months or more receive no z-scores and are excluded by design.
3. **Deciding pay, bonuses, or dismissal of enumerators.** Per-team evening signals (`Tonight`) are statistical screening tools for supportive supervision and equipment checks (scales, boards, tapes), not disciplinary scorecards. See the [simulation results](VALIDATION.md#3-per-team-tonight-simulation-performance) for chance findings.
4. **Replacing a survey manager or nutrition committee.** Deciding whether to accept a survey, re-measure a cluster, or classify a food-security phase requires field context that no spreadsheet calculation possesses.

## Methodological limits and explicit design choices

- **The plausibility score itself is disputed.** The SMART ten-criterion point total is shown alongside the seven-item WHO/UNICEF working group view (which advises against formal hypothesis tests or scoring to judge a survey). Lengthboard never prints "valid", "invalid", "pass", "fail", or "reject" for any survey.
- **Survey-average limits can hide severe wasting (the blind spot).** When the lower limit (survey mean minus three z units) is at or above −3, all WHZ scores below −3 are excluded. Recorded oedema still counts as severe. Compare the fixed-limit results and review excluded children.
- **What the referral reminder cannot know.** It lists arm readings below 115 mm and recorded oedema among the rows in the analysis. Rows with an arm reading that could not be used are named beside it. Without an oedema column (`G20`) neither the reminder nor any rate counts children with oedema, and the page, the report and the command line say so.
- **`Tonight` counts from the first day.** A team that rounded on Monday and stopped on Tuesday stays marked for some evenings. The evening alone is printed beside the count, without a test of its own. Teams under 20 children get the plain number of readings ending in 0 or 5 and no verdict.
- **What `Tonight` misses.** In [simulation](VALIDATION.md#3-per-team-tonight-simulation-performance), extra scatter without rounding triggered a priority alert for the affected team on only 136 of 1,000 evenings at 80 children per team. Repeat measurements independently.
- **Measurement-error experiment is synthetic.** Moving the ruler's foot-piece adds simulated Gaussian error to heights only; it never alters the recorded survey used in Checks, Rates, Tonight, or Report. Adding random error also washes out 0/5 digit heaping — a flat digit distribution never proves careful measurement. The three marks on that ruler come from [21 teams of trainees in Ethiopia](https://doi.org/10.1093/cdn/nzaa139), not from the survey that is open.
- **Arm circumference cut-offs.** For children aged 6–59 months see WHO guidance on [severe acute malnutrition](https://www.who.int/tools/elena/interventions/sam-identification) and [moderate acute malnutrition](https://www.who.int/tools/elena/interventions/food-children-mam). Arm measurements under 115 mm fall in the severe category, and 115 to under 125 mm in the moderate category unless oedema is present. Confirm age and local protocols. A height proxy cannot establish age.
- **File and design limits.** The browser uses ages 6–59 months by default. Check the column mapping, sampling weights, clusters and strata before interpreting intervals. Without cluster identifiers, rows are treated as independent. The CLI reads the first nonempty visible sheet when available. The reader limits input to 32 MiB, selected workbook XML to 64 MiB, a grid to 60,000 rows and 1,024 columns, and expansion to two million cells. Analysis stops above 50,000 data rows. Export values as CSV if a workbook uses unsupported features.
- **Our chosen thresholds (not taken from an external standard):**
  - Guard `G14` plain limits that turn extreme typos into missing values: weight outside `0.5–60 kg`, height outside `35–150 cm`, arm circumference outside `50–350 mm`, and codes for missing values (`999`, `999.9`, `9999`, `-9`, plus `99`/`99.9` on weight and age, while `99.9 cm` stays a real child height). Guard `G19` does the same for cells that are not a number or a date.
  - Both guards list every row. They stop the analysis when more than 5% of the filled cells of a column, and at least three, drop out. Below that the rate is computed without those children, and the report says how many.
  - A column that mixes units (`G02`, `G03`, `G04`) always stops, even for one row. The repair converts only the rows concerned. A single stray value may be a typing error and not another unit, so counting it as missing is offered beside the conversion.
  - Children with unknown age are kept for weight-for-height and arm circumference only when height is `65.0–110.0 cm`.
  - Under 30 children in a rate denominator: counts only, no percentages.
  - Under 100 children in the analysis: individual checks are shown, but no total score and no classification band.
  - Fewer than 10 degrees of freedom (`clusters - strata < 10`): intervals are shown with a warning to treat the range as rough; at `df < 1` no interval is shown.
  - Problematic total band: `25 or more` (the SMART guide prints `>25` in its summary table and `25 or higher` in its version history).
  - Swapped-sex guard `G05b` threshold (`e > 0.5`, `n >= 150`) is a prompt to check the coding against the original form. Its accuracy is unknown.
- **Review status.** Neither the code nor the French translation has been reviewed by a nutrition expert yet (see [PROVENANCE.md](./PROVENANCE.md)).

## Deliberately out of scope for 0.1.0

See [ROADMAP.md](../ROADMAP.md) for features intentionally excluded (mortality analysis, `.as` and legacy `.xls` readers, combined GAM, typing in re-measurement results for TEM/error per team, IPC classification, cluster PPS sampling, and any automatic "fixing" of measurements).
