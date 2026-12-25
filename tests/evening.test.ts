// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  analyse,
  guessMapping,
  openSheet,
  readText,
  surveyLimits,
  tonight,
  type UnitFinding,
} from '../src/core/index.ts';
import { describeEvening } from '../src/web/evening.ts';

// The example the page opens as "a survey with teams": District G alone.
const lines = readFileSync('data/examples/two-districts.csv', 'utf8').split(/\r?\n/);
const sheet = readText([lines[0], ...lines.filter((l) => l.startsWith('District G,'))].join('\n'));
const survey = analyse(openSheet(sheet, guessMapping(sheet), {}));
const chosen = '2023-12-10';
const firstDay = '2023-12-02';

/** What the page prints beside one mark, for a unit seen on the chosen evening. */
function lineFor(by: 'team' | 'cluster', unit: string, lang: 'en' | 'fr', day = chosen) {
  const soFar = survey.scored.filter((c) => c.measured !== null && c.measured <= day);
  const own = soFar.filter((c) => c[by] === unit);
  const report = tonight(survey.scored, by, { until: day }).find((u) => u.unit === unit);
  const finding = report?.findings.find((f) => f.level === 'first');
  if (!finding) throw new Error(`${by} ${unit} carries no mark on ${day}`);
  const said = describeEvening(finding, own, {
    by,
    firstDay,
    chosen: day,
    limits: surveyLimits(soFar),
    lang,
  });
  return { own, said };
}

describe('the chosen evening beside a mark', () => {
  it('names the evening on which a marked team measured nobody, not the first day on which it did', () => {
    const { own, said } = lineFor('team', '1', 'en');
    expect(own.filter((c) => c.measured === firstDay)).toHaveLength(23);
    expect(own.filter((c) => c.measured === chosen)).toHaveLength(0);
    expect(said).toEqual({
      since: 'Counted from the first day (2 Dec 2023).',
      text: 'This team measured nobody on 10 Dec 2023.',
      nobody: true,
    });
    expect(lineFor('team', '1', 'fr').said?.text).toBe("Cette équipe n'a mesuré personne le 10/12/2023.");
  });

  it('speaks of a cluster, not of a team, when the marks are per cluster', () => {
    const { said: team, own } = lineFor('team', '1', 'en');
    expect(team?.nobody).toBe(true);
    const finding = { test: 'flags', level: 'first', value: 1, n: 20, p: 0 } as unknown as UnitFinding;
    const at = { by: 'cluster', firstDay, chosen, limits: surveyLimits(survey.scored) } as const;
    expect(describeEvening(finding, own, { ...at, lang: 'en' })?.text).toBe(
      'Nobody was measured in this cluster on 10 Dec 2023.',
    );
    expect(describeEvening(finding, own, { ...at, lang: 'fr' })?.text).toBe(
      "Personne n'a été mesuré dans cette grappe le 10/12/2023.",
    );
  });

  it('adds nothing on the first day, when the evening and the count are the same children', () => {
    const { own } = lineFor('team', '1', 'en');
    const finding = { test: 'flags', level: 'first', value: 1, n: 20, p: 0 } as unknown as UnitFinding;
    const at = {
      by: 'team',
      firstDay,
      chosen: firstDay,
      limits: surveyLimits(survey.scored),
      lang: 'en',
    } as const;
    expect(describeEvening(finding, own, at)).toBeNull();
  });
});
