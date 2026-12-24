import { describe, expect, it } from 'vitest';
import { groups } from '../src/proof/checks.ts';
import { lintChecks, runCheck } from '../src/proof/harness.ts';

describe('proof checks', () => {
  it('the list itself is well formed', () => expect(lintChecks(groups)).toEqual([]));
  for (const g of groups) {
    describe(g.title, () => {
      for (const c of g.checks) {
        it(`${c.id}: ${c.claim}`, async () => {
          const r = await runCheck(c);
          expect(r.error).toBeUndefined();
          expect(['match', 'differs'], `expected ${c.expected}, got ${r.actual}`).toContain(r.verdict);
        });
      }
    });
  }
});
