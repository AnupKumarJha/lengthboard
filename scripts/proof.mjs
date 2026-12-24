// SPDX-License-Identifier: GPL-3.0-or-later
// Runs the ground-truth checks and prints a table. `npm run proof -- --json` writes docs/proof-results.json as well.
import { writeFileSync } from 'node:fs';
import { runAll, summarise } from '../lib/harness.js';
import { groups } from '../lib/proof.js';

const results = await runAll(groups);
const byGroup = new Map(
  groups.map((g) => [g.id, summarise(results.filter((r) => g.checks.includes(r.check)))]),
);
const line = (a, b, c, d, e) =>
  console.log(
    `${a.padEnd(46)}${String(b).padStart(8)}${String(c).padStart(8)}${String(d).padStart(9)}${String(e).padStart(8)}`,
  );
line('Compared with published values', 'checks', 'match', 'differs', 'fail');
for (const g of groups) {
  const s = byGroup.get(g.id);
  line(g.title.slice(0, 45), s.total, s.match, s.differs, s.fail + s.error);
}
const s = summarise(results);
line('Total', s.total, s.match, s.differs, s.fail + s.error);
for (const r of results) {
  if (r.verdict === 'match') continue;
  console.log(
    `\n${r.verdict.toUpperCase()} ${r.check.id}: ${r.check.claim}\n  expected ${r.check.expected}, got ${r.actual ?? r.error}${r.check.knownDifference ? `\n  why: ${r.check.knownDifference}` : ''}`,
  );
}
if (process.argv.includes('--json')) {
  writeFileSync(
    'docs/proof-results.json',
    `${JSON.stringify({ summary: s, results: results.map((r) => ({ id: r.check.id, claim: r.check.claim, source: r.check.source, expected: r.check.expected, tolerance: r.check.tolerance ?? 0, actual: r.actual, verdict: r.verdict })) }, null, 2)}\n`,
  );
}
process.exit(s.fail + s.error > 0 || s.total === 0 ? 1 : 0);
