// SPDX-License-Identifier: GPL-3.0-or-later
import { fmtInt, type Lang } from '../../i18n/index.ts';

/** Evenings per 1,000 when the affected team was marked "look here first". Printed by `npm run simulate`. */
const SIMULATED = [
  [76, 310, 756, 990],
  [499, 916, 1000, 1000],
  [1000, 1000, 1000, 1000],
  [15, 53, 136, 380],
];
const TEAM_SIZES = [20, 40, 80, 150];

interface SimulationWords {
  defect: string;
  children: string;
  rows: [string, string, string, string];
}

export function SimulationTable({ words, lang }: { words: SimulationWords; lang: Lang }) {
  return (
    <div
      class="table-scroll"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable table must be keyboard-focusable
      tabIndex={0}
    >
      <table class="data-table">
        <thead>
          <tr>
            <th>{words.defect}</th>
            {TEAM_SIZES.map((n) => (
              <th key={n} class="num-cell">
                {n} {words.children}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {SIMULATED.map((counts, i) => (
            <tr key={words.rows[i]}>
              <td>{words.rows[i]}</td>
              {counts.map((c, k) => (
                <td key={TEAM_SIZES[k]} class="num-cell num">
                  {fmtInt(c, lang)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
