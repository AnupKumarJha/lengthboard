# Lengthboard

Check a child nutrition survey while the children can still be measured again.

**Live tool:** [https://lengthboard.vercel.app](https://lengthboard.vercel.app) (works offline after the first visit; nothing leaves your device)

![Lengthboard showing the Kabul survey's height digit pile-up on 0 and 5 alongside the sliding foot-piece measurement-error experiment](docs/screenshot.png)

## Try it in 60 seconds

**In the browser:** Open [https://lengthboard.vercel.app](https://lengthboard.vercel.app). The published Kabul survey (873 children) is already loaded and answered. Slide the wooden foot-piece to see how random measuring error pushes up wasting rates, or click **Open a survey** to drop your own `.xlsx` or `.csv` file. Switch to French with **FR**.

**From the command line** (Node 20 or newer):

```sh
npx github:AnupKumarJha/lengthboard check data/examples/kabul.csv
npx github:AnupKumarJha/lengthboard tonight data/examples/two-districts.csv --until 2023-12-03
npx github:AnupKumarJha/lengthboard samplesize --rate 12 --margin 3 --deff 1.6 --clusters 30 --household 6 --under5 18 --nonresponse 5
```

**Inside a JavaScript or TypeScript project:**

```sh
npm install github:AnupKumarJha/lengthboard
```

```ts
import { analyse, guessMapping, openSheet, readFile } from 'lengthboard';

const [sheet] = readFile(bytes, 'survey.xlsx');
const opened = openSheet(sheet, guessMapping(sheet));
if (!opened.blocked) {
  const survey = analyse(opened);
  console.log(survey.checks.total, survey.rates);
}
```

## How we know it is right

Press one button on the [Proof page](https://lengthboard.vercel.app/proof) to run the exact same 114 checks in your own browser, or run `npm run proof` locally:

| Compared with published values         |  Checks |   Match | Differs |  Fail |
| -------------------------------------- | ------: | ------: | ------: | ----: |
| Z-scores and WHO tables                |      29 |      29 |       0 |     0 |
| Whole columns from other programs      |       8 |       7 |       1 |     0 |
| Last digits, shape and balance         |      24 |      24 |       0 |     0 |
| Limits, points and severity bands      |      19 |      19 |       0 |     0 |
| Severe among all wasted                |      12 |      12 |       0 |     0 |
| Rates, cluster intervals and quantiles |      14 |      14 |       0 |     0 |
| Sample size planner                    |       8 |       8 |       0 |     0 |
| **Total**                              | **114** | **113** |   **1** | **0** |

The one explained difference (`c02`) compares the 87 cm weight-for-height table rule against the Kabul file's precomputed column (822 of 873 agree; all 873 match under the 85 cm rule in `c01`), demonstrating how table-rule choice shifts 51 children. Nine larger whole-set comparisons (against official WHO/Stata outputs, 12 WHO printed PDF tables, and WebAssembly R 4.6.0 running `anthro` 1.1.0, `survey` 4.5, and `nipnTK` 0.2.2) are recorded in [docs/VALIDATION.md](docs/VALIDATION.md).

## Limits and misuse

- **Not reviewed by a nutrition expert yet.** The code, tests, and French translation were drafted with AI coding assistants under the maintainer's direction and checked mechanically; see [docs/PROVENANCE.md](docs/PROVENANCE.md).
- **French is not reviewed yet.** All French copy is machine-drafted and awaiting a French-speaking nutrition professional.
- **Not for diagnosing or treating a child.** Not for children aged 60 months or older, adults, staff pay or dismissal decisions, or replacing a survey manager.
- **The plausibility score itself is disputed.** The WHO/UNICEF working group advises against judging a survey by a score; Lengthboard displays both views side by side and never labels a survey with a binary verdict.
- **Evening checks miss careless measuring that leaves no rounding.** Adding random scatter without digit heaping is detected on only 14% of evenings at 80 children per team; use the printable blind re-measurement slip to catch it.

Read [docs/LIMITS.md](docs/LIMITS.md) before using Lengthboard in fieldwork.

## How it works in brief

Lengthboard ships a pure TypeScript core (`src/core/`, zero DOM or network dependencies) with lossless packed WHO 2006 Child Growth Standards LMS tables, a lightweight `.csv`/`.xlsx` reader with 18 unit and coding guards (`G01`–`G18`), SMART plausibility checks alongside the WHO/UNICEF seven-item view, Holm-adjusted per-team evening screening (`Tonight`), Taylor-linearised cluster prevalence with logit intervals, a printable blind re-measurement slip, and the ENA sample-size planner.

| Existing tool               | What it does                                              | Why someone might still want Lengthboard                                                                 |
| --------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| ENA for SMART               | Reference Windows program (32-bit, listed Jan 2020)       | Runs only on Windows                                                                                     |
| SMART+                      | Official digital survey platform (app, server, dashboard) | Great when adopted before a survey; Lengthboard opens any existing spreadsheet with no server or account |
| WHO Anthro Survey Analyser  | Official online z-scores and prevalence                   | Uploads the survey file to a server                                                                      |
| `anthro`, `nipnTK`, `mwana` | Open, well-tested R packages                              | Require R; Lengthboard checks itself against all three                                                   |

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/DPG.md](docs/DPG.md).

## Roadmap and contributing

Deliberately deferred features (mortality analysis, combined GAM, typing in re-measurement TEM, Arabic RTL) are listed in [ROADMAP.md](ROADMAP.md). Contributions — especially wrong-result reports, domain reviews, and French reviews — are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence and citation

Source code is licensed under **GPL-3.0-or-later** ([LICENSE](LICENSE)); original documentation is **CC BY 4.0**. Because the bundled WHO growth tables and `nipnTK` check datasets are `GPL-3.0-only` ([data/SOURCES.md](data/SOURCES.md)), **the package as a whole is distributed under GPL version 3**. Third-party licences are listed in [THIRD_PARTY.md](THIRD_PARTY.md). Cite using [CITATION.cff](CITATION.cff).

Independent project. Not made, approved or endorsed by WHO, UNICEF, the SMART Initiative or the authors of ENA.
