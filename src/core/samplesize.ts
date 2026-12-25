// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * How many children, people and households a survey needs. Formulas and worked examples: ENA manual, printed pp. 64-66.
 * Results are rounded to the nearest whole number, as the manual does.
 */
import { tQuantile } from './stats.ts';

export interface RatePlan {
  /** Expected rate in percent. */
  rate: number;
  /** Wanted precision, plus or minus, in percent points. */
  margin: number;
  /** Design effect. 1 for a simple random sample. */
  deff?: number;
  /** Number of clusters. Leave out for a simple random sample. */
  clusters?: number;
  /** All children aged 6-59 months in the area. Matters below 10,000. See `childrenInArea`. */
  population?: number;
}

export interface DeathPlan {
  ratePer10000PerDay: number;
  margin: number;
  /** Length of the recall period. */
  days: number;
  deff?: number;
  clusters?: number;
}

export type PlanProblem =
  | 'rate-outside'
  | 'margin-not-positive'
  | 'margin-reaches-zero'
  | 'clusters-too-few'
  | 'deff-not-positive'
  | 'deff-below-one'
  | 'deff-very-high'
  | 'not-a-number'
  | 'population-not-positive'
  | 'days-not-positive'
  | 'household-outside';

/** A plan that cannot be calculated. `problem` says what to change. */
export class PlanError extends Error {
  readonly problem: PlanProblem;
  constructor(problem: PlanProblem) {
    super(problem);
    this.name = 'PlanError';
    this.problem = problem;
  }
}

/** Share of children under five who are 6 to 59 months old, as the manual assumes. */
export const SHARE_6_TO_59 = 0.9;
/** The manual's limit between a small and a large population of children. */
export const SMALL_POPULATION = 10_000;

/** 1.96 for a simple random sample; Student's t with one less than the number of clusters otherwise. */
const quantile = (clusters: number | undefined): number =>
  clusters === undefined ? 1.96 : tQuantile(0.975, clusters - 1);

const need = (ok: boolean, problem: PlanProblem) => {
  if (!ok) throw new PlanError(problem);
};

function checkShared(p: { margin: number; deff?: number; clusters?: number }, rate: number) {
  need(p.margin > 0, 'margin-not-positive');
  need(p.margin < rate, 'margin-reaches-zero');
  need(p.clusters === undefined || (Number.isInteger(p.clusters) && p.clusters >= 2), 'clusters-too-few');
  need(p.deff === undefined || (Number.isFinite(p.deff) && p.deff > 0), 'deff-not-positive');
}

/** Things to tell the user that do not stop the calculation. */
export const planWarnings = (p: { deff?: number }): PlanProblem[] =>
  p.deff === undefined || !(p.deff > 0)
    ? []
    : p.deff < 1
      ? ['deff-below-one']
      : p.deff > HIGHEST_USUAL_DEFF
        ? ['deff-very-high']
        : [];

/** Above this a design effect is more likely a slip of the decimal sign than a plan. Our choice. */
export const HIGHEST_USUAL_DEFF = 5;

/** Children to measure for a rate with the wanted margin. */
export function sampleForRate(p: RatePlan): number {
  need(p.rate > 0 && p.rate < 100, 'rate-outside');
  checkShared(p, p.rate);
  need(
    p.population === undefined || (Number.isFinite(p.population) && p.population > 0),
    'population-not-positive',
  );
  const share = p.rate / 100;
  const margin = p.margin / 100;
  const n = (quantile(p.clusters) ** 2 * share * (1 - share) * (p.deff ?? 1)) / margin ** 2;
  const small = p.population !== undefined && p.population < SMALL_POPULATION;
  return Math.round(small ? n / (1 + n / (p.population as number)) : n);
}

/** People to ask about for a death rate with the wanted margin. */
export function sampleForDeaths(p: DeathPlan): number {
  need(p.ratePer10000PerDay > 0 && p.ratePer10000PerDay < 10_000, 'rate-outside');
  checkShared(p, p.ratePer10000PerDay);
  need(Number.isFinite(p.days) && p.days > 0, 'days-not-positive');
  const rate = p.ratePer10000PerDay / 10_000;
  const margin = p.margin / 10_000;
  return Math.round((quantile(p.clusters) ** 2 * rate * (p.deff ?? 1)) / (margin ** 2 * p.days));
}

/** Children aged 6 to 59 months in an average household. `shareUnderFive` is in percent. */
export function childrenPerHousehold(householdSize: number, shareUnderFive: number): number {
  need(
    Number.isFinite(householdSize) && householdSize > 0 && shareUnderFive > 0 && shareUnderFive < 100,
    'household-outside',
  );
  return householdSize * (shareUnderFive / 100) * SHARE_6_TO_59;
}

/** Children aged 6 to 59 months among `people`. */
export const childrenInArea = (people: number, shareUnderFive: number): number =>
  Math.round(childrenPerHousehold(people, shareUnderFive));

const allowForRefusals = (visits: number, nonResponse: number): number => {
  need(nonResponse >= 0 && nonResponse < 100, 'household-outside');
  return Math.round(visits / (1 - nonResponse / 100));
};

/** Households to visit to find that many children. Shares in percent. */
export function households(p: {
  children: number;
  householdSize: number;
  shareUnderFive: number;
  nonResponse?: number;
}): number {
  need(Number.isSafeInteger(p.children) && p.children > 0, 'household-outside');
  return allowForRefusals(
    p.children / childrenPerHousehold(p.householdSize, p.shareUnderFive),
    p.nonResponse ?? 0,
  );
}

/** Households to visit to hear about that many people. */
export function householdsFromPersons(p: {
  persons: number;
  householdSize: number;
  nonResponse?: number;
}): number {
  need(
    Number.isSafeInteger(p.persons) &&
      p.persons > 0 &&
      Number.isFinite(p.householdSize) &&
      p.householdSize > 0,
    'household-outside',
  );
  return allowForRefusals(p.persons / p.householdSize, p.nonResponse ?? 0);
}
