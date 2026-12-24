# Third-party software and fonts

Lengthboard bundles or depends on the following open-source libraries, fonts, and datasets:

| Component                                                                                                                   | Version           | Licence                   | Use                                                                      |
| --------------------------------------------------------------------------------------------------------------------------- | ----------------- | ------------------------- | ------------------------------------------------------------------------ |
| [Preact](https://preactjs.com/)                                                                                             | 11.x              | MIT                       | Browser user interface                                                   |
| [fflate](https://github.com/101arrowz/fflate)                                                                               | 0.8.x             | MIT                       | Decompressing `.xlsx` workbooks in the browser and Node                  |
| [Barlow & Barlow Semi Condensed](https://github.com/jpt/barlow) (`@fontsource/barlow`, `@fontsource/barlow-semi-condensed`) | 5.x               | SIL Open Font License 1.1 | Self-hosted typography for ruler numerals and body text                  |
| WHO Child Growth Standards LMS tables (via WHO `anthro`)                                                                    | commit `b776d8a1` | GPL-3.0-only              | Growth reference curves (see `data/SOURCES.md`)                          |
| `nipnTK` example & check datasets                                                                                           | commit `742b86c4` | GPL-3.0-only              | Kabul example and digit/flag checks (see `data/SOURCES.md`)              |
| `mwana` example & check datasets                                                                                            | commit `c9090676` | GPL-3.0-or-later          | Two-districts example and prevalence/MUAC checks (see `data/SOURCES.md`) |

Because the WHO growth tables and `nipnTK` datasets are licensed under `GPL-3.0-only`, the Lengthboard package as a whole is distributed under **GPL version 3**.
