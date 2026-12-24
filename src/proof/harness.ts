// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The proof harness. The same list of checks runs in three places: the test suite, the command line
 * (`npm run proof`) and the Proof page in a visitor's own browser. What you see on the page is what CI runs.
 */

export interface Source {
  /** Human title of the publication, standard or dataset. */
  title: string;
  /** Where in it the expected value is printed: page, table, example or record number. */
  where: string;
  url: string;
}

export interface Check {
  /** Stable id, for example "fao56-ex17". Never reused for a different check. */
  id: string;
  /** One sentence a layperson can follow. */
  claim: string;
  source: Source;
  /** The published value. */
  expected: number | string | boolean;
  /** Largest accepted absolute difference for numeric checks. Zero means exact. */
  tolerance?: number;
  /** Why the tolerance is what it is, for example "the source rounds to one decimal". Required when tolerance > 0. */
  toleranceReason?: string;
  unit?: string;
  /** Known, explained disagreement with the source. Reported as "differs", never hidden, and does not fail the run. */
  knownDifference?: string;
  knownActual?: number;
  /** Runs the real library code and returns the value to compare. */
  run: () => number | string | boolean | Promise<number | string | boolean>;
}

export interface Group {
  id: string;
  title: string;
  /** What this group establishes and why it matters to a user. */
  about: string;
  checks: Check[];
}

export type Verdict = 'match' | 'differs' | 'fail' | 'error';

export interface Result {
  check: Check;
  verdict: Verdict;
  actual?: number | string | boolean;
  difference?: number;
  error?: string;
  ms: number;
}

const now = () => (typeof performance === 'undefined' ? 0 : performance.now());

export async function runCheck(check: Check): Promise<Result> {
  const start = now();
  try {
    const actual = await check.run();
    const ms = now() - start;
    let ok: boolean;
    let difference: number | undefined;
    if (typeof check.expected === 'number' && typeof actual === 'number') {
      difference = Math.abs(actual - check.expected);
      // A hair of slack for binary floating point so that 0.1 + 0.2 style noise at the exact edge is not a failure.
      ok =
        Number.isFinite(actual) &&
        difference <= (check.tolerance ?? 0) + 1e-12 * Math.max(1, Math.abs(check.expected));
    } else {
      ok = actual === check.expected;
    }
    return {
      check,
      verdict: check.knownDifference
        ? actual === check.knownActual
          ? 'differs'
          : 'fail'
        : ok
          ? 'match'
          : 'fail',
      actual,
      difference,
      ms,
    };
  } catch (e) {
    return { check, verdict: 'error', error: e instanceof Error ? e.message : String(e), ms: now() - start };
  }
}

/** Runs every check in order, reporting each result as it lands. Yields so a browser can paint between checks. */
export async function runAll(
  groups: Group[],
  onResult?: (r: Result, group: Group) => void,
): Promise<Result[]> {
  const out: Result[] = [];
  for (const g of groups) {
    for (const c of g.checks) {
      const r = await runCheck(c);
      out.push(r);
      onResult?.(r, g);
      if (onResult) await new Promise((done) => setTimeout(done, 0));
    }
  }
  return out;
}

export interface Summary {
  total: number;
  match: number;
  differs: number;
  fail: number;
  error: number;
}

export function summarise(results: Result[]): Summary {
  const s: Summary = { total: results.length, match: 0, differs: 0, fail: 0, error: 0 };
  for (const r of results) s[r.verdict]++;
  return s;
}

/** Structural mistakes in the check list itself. The test suite asserts this is empty. */
export function lintChecks(groups: Group[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const g of groups) {
    for (const c of g.checks) {
      if (seen.has(c.id)) problems.push(`duplicate id ${c.id}`);
      seen.add(c.id);
      if (!/^https?:\/\//.test(c.source.url)) problems.push(`${c.id}: source needs a URL`);
      if (!c.source.where.trim()) problems.push(`${c.id}: say where in the source the value is printed`);
      if ((c.tolerance ?? 0) > 0 && !c.toleranceReason) problems.push(`${c.id}: tolerance without a reason`);
      if (typeof c.expected === 'number' && !Number.isFinite(c.expected))
        problems.push(`${c.id}: expected is not finite`);
    }
  }
  return problems;
}
