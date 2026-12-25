// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Tonight's blind slip: which children to measure again tomorrow. Children beyond the limits are mixed with children drawn
 * at random, and the team is not told which is which. The Demographic and Health Surveys work this way: DHS Qualitative
 * Research Studies 25, printed pp. 14-15, https://dhsprogram.com/pubs/pdf/QRS25/QRS25.pdf
 */
import { beyond, fixedLimits, LIMITED, surveyLimits, within } from './limits.ts';
import { mulberry32, shuffle } from './random.ts';
import { moments } from './stats.ts';
import { byName } from './tonight.ts';
import type { IndexKey, Scored, Sex, ZScores } from './types.ts';
import { clusterName } from './types.ts';

/** The measurement that looks doubtful. `unclear` when the scores do not single one out. */
export type Suspect = 'height' | 'weight' | 'age' | 'unclear';
export type Reference = Record<'haz' | 'waz' | 'whz', { mean: number; sd: number }>;

/** What the team gets. No earlier value and no reason: a slip that hints at the answer is worth nothing. */
export interface SlipRow {
  row: number;
  cluster: string | null;
  team: string | null;
  household: string | null;
  label: string | null;
  sex: Sex | null;
  months: number | null;
}

/** What the manager keeps. */
export interface SlipKey {
  row: number;
  reason: 'beyond-limits' | 'random';
  suspect: Suspect | null;
  /** The scores that were beyond the limits. */
  index: IndexKey[];
}

/**
 * One wrong measurement spoils the two scores that use it and leaves the third ordinary: with a wrong height, weight-for-age
 * still looks normal. The tool names the measurement and never proposes a corrected value.
 */
export function suspect(z: ZScores, reference: Reference): Suspect {
  const { haz, waz, whz } = z;
  if (haz === null || waz === null || whz === null) return 'unclear';
  const far = (value: number, r: { mean: number; sd: number }) => Math.abs((value - r.mean) / r.sd);
  const by: { what: Suspect; distance: number }[] = [
    { what: 'height', distance: far(waz, reference.waz) },
    { what: 'weight', distance: far(haz, reference.haz) },
    { what: 'age', distance: far(whz, reference.whz) },
  ];
  by.sort((a, b) => a.distance - b.distance);
  const [best, next] = by as [(typeof by)[0], (typeof by)[0]];
  return best.distance < 2.5 && next.distance - best.distance >= 1 ? best.what : 'unclear';
}

/** Mean and spread of the three indices in this survey, after the limits. `null` when one of them cannot be had. */
export function referenceOf(children: readonly Scored[]): Reference | null {
  const limits = surveyLimits(children);
  const out: Partial<Reference> = {};
  for (const index of LIMITED) {
    const m = moments(within(children, index, limits));
    if (!m) return null;
    out[index] = { mean: m.mean, sd: m.sd };
  }
  return out as Reference;
}

/**
 * Builds the slip and its key for the rows in `scope`. Every child beyond either kind of limits is on it, plus a random
 * share of the others: `randomShare` of them, and at least one per cluster.
 */
export function remeasureSlip(
  all: readonly Scored[],
  scope: readonly number[],
  seed: number,
  options: { randomShare?: number } = {},
): { slip: SlipRow[]; key: SlipKey[] } {
  const { randomShare = 0.1 } = options;
  const uniform = mulberry32(seed);
  const rules = [surveyLimits(all), fixedLimits()];
  const reference = referenceOf(all);
  const wanted = new Set(scope);
  const clusters = new Map<string, { flagged: SlipKey[]; others: Scored[] }>();
  const rowOf = new Map<number, Scored>();

  for (const c of all) {
    if (!wanted.has(c.row)) continue;
    rowOf.set(c.row, c);
    const name = clusterName(c) ?? '';
    let own = clusters.get(name);
    if (!own) {
      own = { flagged: [], others: [] };
      clusters.set(name, own);
    }
    const index = LIMITED.filter((i) => rules.some((limits) => beyond(c.z[i], i, limits)));
    if (index.length === 0) own.others.push(c);
    else
      own.flagged.push({
        row: c.row,
        reason: 'beyond-limits',
        suspect: reference ? suspect(c.z, reference) : 'unclear',
        index,
      });
  }

  const names = [...clusters.keys()].sort(byName);
  const drawn = drawOthers(
    names.map((n) => clusters.get(n)?.others ?? []),
    randomShare,
    uniform,
  );
  const key: SlipKey[] = [];
  names.forEach((name, i) => {
    const random = (drawn[i] as Scored[]).map(
      (c): SlipKey => ({ row: c.row, reason: 'random', suspect: null, index: [] }),
    );
    // Mixed within the cluster, so the order on the paper gives nothing away.
    key.push(...shuffle([...(clusters.get(name)?.flagged ?? []), ...random], uniform));
  });
  const slip = key.map(({ row }): SlipRow => {
    const child = rowOf.get(row) as Scored;
    const cluster = clusterName(child);
    const { team, household, label, sex, months } = child;
    return { row, cluster, team, household, label, sex, months };
  });
  return { slip, key };
}

/** One child from every cluster that has any left, then more from anywhere until the share is reached. */
function drawOthers(others: Scored[][], share: number, uniform: () => number): Scored[][] {
  const pools = others.map((list) => shuffle([...list], uniform));
  const total = others.reduce((sum, list) => sum + list.length, 0);
  const wanted = Math.min(
    total,
    Math.max(pools.filter((p) => p.length > 0).length, Math.ceil(share * total)),
  );
  const drawn = pools.map((p) => p.splice(0, 1));
  const rest = shuffle(
    pools.flatMap((p, i) => p.map((c) => ({ c, i }))),
    uniform,
  );
  const still = wanted - drawn.reduce((sum, d) => sum + d.length, 0);
  for (const { c, i } of rest.slice(0, Math.max(0, still))) drawn[i]?.push(c);
  return drawn;
}
