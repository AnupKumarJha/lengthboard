// SPDX-License-Identifier: GPL-3.0-or-later
// A controlled test of the six Tonight statistics, not a model of field populations.
// Supply z directly so one defect can be varied without changing the other inputs.
import { mulberry32, normalFrom, tonight } from '../lib/index.js';

const uniform = mulberry32(20261225);
const normal = normalFrom(uniform);
const trials = 1000;
const teams = 6;
const sizes = [20, 40, 80, 150];
const scenarios = ['quiet', 'round30', 'round50', 'round100', 'scatter'];
function simulate(n, scenario) {
  let first = 0,
    maybe = 0;
  for (let day = 0; day < trials; day++) {
    const rows = [];
    for (let t = 0; t < teams; t++) {
      for (let i = 0; i < n; i++) {
        let cm = (650 + Math.floor(450 * uniform())) / 10;
        const kg = (65 + Math.floor(120 * uniform())) / 10;
        const muacMm = 110 + Math.floor(60 * uniform());
        let whz = -0.5 + normal();
        if (t === 0 && scenario.startsWith('round') && uniform() < Number(scenario.slice(5)) / 100)
          cm = Math.round(cm * 2) / 2;
        if (t === 0 && scenario === 'scatter') whz += normal();
        rows.push({
          cm,
          kg,
          muacMm,
          team: String(t),
          cluster: null,
          z: { whz: Math.round(whz * 100) / 100, haz: null, waz: null },
        });
      }
    }
    const reports = tonight(rows, 'team');
    const tested = scenario === 'quiet' ? reports : reports.filter((r) => r.unit === '0');
    const any = (level) => tested.some((r) => r.findings.some((f) => f.level === level));
    if (any('first')) first++;
    if (any('maybe')) maybe++;
  }
  return { first, maybe };
}
console.log({ trials, teams, sizes });
for (const scenario of scenarios)
  console.log(scenario, JSON.stringify(sizes.map((n) => simulate(n, scenario))));
