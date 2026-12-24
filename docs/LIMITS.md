# Limits and intended misuse prevention

Lengthboard is a data-quality and survey-analysis tool for **population-level anthropometric surveys of children aged 0 to 59 months**. It is an independent project and is not made, approved, or endorsed by WHO, UNICEF, the SMART Initiative, or the authors of ENA.

## What Lengthboard must NOT be used for

1. **Diagnosing or treating an individual child.** Clinical admission to therapeutic or supplementary feeding programs must follow national nutrition protocols and clinical examination by trained health staff. When the tool detects children in the uploaded file with arm circumference under 115 mm or bilateral pitting oedema, it flags their row numbers immediately so the survey manager can verify referral — it does not diagnose them.
2. **Children aged 60 months or older, or adults.** WHO Child Growth Standards stop at 1,826 days (60 months). Children aged 60 months or more receive no z-scores and are excluded by design.
3. **Deciding pay, bonuses, or dismissal of enumerators.** Per-team evening signals (`Tonight`) are statistical screening tools for supportive supervision and equipment checks (scales, boards, tapes), not disciplinary scorecards. Chance alone produces "could be chance" flags on roughly half of quiet evenings.
4. **Replacing a survey manager or nutrition committee.** Deciding whether to accept a survey, re-measure a cluster, or classify a food-security phase requires field context that no spreadsheet calculation possesses.

## Methodological limits and explicit design choices

- **The plausibility score itself is disputed.** The SMART ten-criterion point total is shown alongside the seven-item WHO/UNICEF working group view (which advises against formal hypothesis tests or scoring to judge a survey). Lengthboard never prints "valid", "invalid", "pass", "fail", or "reject" for any survey.
- **Survey-average limits can hide severe wasting (the blind spot).** Under the SMART rule (`mean +/- 3 SD`), if a survey's mean weight-for-height is above `0.00` (so `mean - 3 >= -3`), every child below `-3` is flagged and excluded, forcing severe wasting to `0%` by construction. Lengthboard detects this automatically and displays a warning beside the zero along with the fixed-limit (WHO rule) count and percentage.
- **What `Tonight` misses.** Simulation shows that per-team digit preference detects rounding reliably once a team has 40–80 children, but careless measuring that adds random scatter (`+1 z` extra SD) without digit heaping is detected on only 14% of evenings at 80 children and 38% at 150 children. That is why the blind re-measurement slip exists.
- **Measurement-error experiment is synthetic.** Moving the ruler's foot-piece adds simulated Gaussian error to heights only; it never alters the recorded survey used in Checks, Rates, Tonight, or Report. Adding random error also washes out 0/5 digit heaping — a flat digit distribution never proves careful measurement.
- **Arm circumference cut-offs.** The 125 mm (moderate) and 115 mm (severe) thresholds follow the 2009 WHO/UNICEF joint statement (and UNICEF Supply Division tape S0145620). National protocols vary; verify against local guidelines.
- **Our chosen thresholds (not taken from an external standard):**
  - Guard `G14` plain limits that turn extreme typos into missing values: weight outside `0.5–60 kg`, height outside `35–150 cm`, arm circumference outside `50–350 mm`, and sentinel codes (`999`, `999.9`, `9999`, `-9`, plus `99`/`99.9` on weight and age — while keeping `99.9 cm` as a real child height).
  - Children with unknown age are kept for weight-for-height and arm circumference only when height is `65.0–110.0 cm`.
  - Under 30 children in a rate denominator: counts only, no percentages.
  - Under 100 children in the analysis: individual checks are shown, but no total score and no classification band.
  - Fewer than 10 degrees of freedom (`clusters - strata < 10`): intervals are shown with a warning to treat the range as rough; at `df < 1` no interval is shown.
  - Problematic total band: `25 or more` (the SMART guide prints `>25` in its summary table and `25 or higher` in its version history).
  - Swapped-sex guard `G05b` threshold (`e > 0.5`, `n >= 150`) was tuned on 45 open surveys; it can be confirmed/overruled by the user, and the report records that confirmation.
- **Review status.** Neither the code nor the French translation has been reviewed by a nutrition expert yet (see [PROVENANCE.md](./PROVENANCE.md)).

## Deliberately out of scope for 0.1.0

See [ROADMAP.md](../ROADMAP.md) for features intentionally excluded (mortality analysis, `.as` and legacy `.xls` readers, combined GAM, typing in re-measurement results for TEM/error per team, IPC classification, cluster PPS sampling, and any automatic "fixing" of measurements).
