// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Ground-truth checks run identically by `npm test`, `npm run proof`, and the Proof page in the browser.
 * Checks use published examples, derived results and recorded reference runs; never loosen a tolerance to get a pass.
 */
import oracleNipntk from '../../data/checks/oracle-nipntk.json' with { type: 'json' };
import oracleSurveys from '../../data/checks/oracle-surveys.json' with { type: 'json' };
import oracleZscores from '../../data/checks/oracle-zscores.json' with { type: 'json' };
import recordedSets from '../../data/checks/sets.json' with { type: 'json' };
import {
  ageGroupTest,
  bandFor,
  beyond,
  chi2Upper,
  childFrom,
  childrenInArea,
  childrenPerHousehold,
  dispersionP,
  estimate,
  expectedAges,
  fixedLimits,
  households,
  householdsFromPersons,
  lastDigits,
  lmsAt,
  lmsAtHeight,
  moments,
  normalCdf,
  pointsFor,
  rate,
  rateFromSpread,
  readText,
  sampleForDeaths,
  sampleForRate,
  scoreChild,
  sdValue,
  severityClass,
  skewStandardError,
  surveyLimits,
  tQuantile,
  twoGroupTest,
  weightForHeightRow,
  YOUNGER_TO_OLDER,
} from '../core/index.ts';
import { dpEx01Csv, flagEx01Csv, mfaz01Csv, mfaz02Csv, wfhz01Csv } from '../data/checks.generated.ts';
import { kabulCsv } from '../data/kabul.generated.ts';
import type { Check, Group, Source } from './harness.ts';
import {
  hashChildren,
  hashSamples,
  hashSurveys,
  inventedChildren,
  inventedSamples,
  inventedSurveys,
} from './invented.ts';

const WHO_IND =
  'https://cdn.who.int/media/docs/default-source/child-growth/child-growth-standards/indicators';
const ANTHRO_TESTS =
  'https://github.com/WorldHealthOrganization/anthro/blob/b776d8a12b1c97369c748b561159fd2ec4f4db58/tests/testthat';
const SMART_GUIDE =
  'https://smartmethodology.org/wp-content/uploads/2015/11/SMART_Plausibility-Check-2015.pdf';
const ENA_MANUAL = 'https://smartmethodology.org/wp-content/uploads/2014/11/ENA-Manual.pdf';
const KABUL_URL =
  'https://github.com/nutriverse/nipnTK/blob/742b86c468b376462aaefbd8c66d4d08bed0e7a2/data-raw/dist.ex01.csv';
const MWANA_TEST =
  'https://github.com/mphimo/mwana/blob/c909067631f643e98c72a692f470ceaa508e7008/tests/testthat/test-prev-wasting-wfhz.R';
const DE_ONIS = 'https://doi.org/10.1017/S1368980018002434';
const NIST_T = 'https://www.itl.nist.gov/div898/handbook/eda/section3/eda3672.htm';
const NIST_CHI2 = 'https://www.itl.nist.gov/div898/handbook/eda/section3/eda3674.htm';
const ORACLE_URL = 'https://github.com/AnupKumarJha/lengthboard/tree/main/research/oracle';

const src = (title: string, where: string, url: string): Source => ({ title, where, url });

const anthroTest = (file: string) => src('WHO anthro R package test suite', file, `${ANTHRO_TESTS}/${file}`);
const nipnArticle = (slug: string, where: string) =>
  src('nipnTK documentation', where, `https://nutriverse.io/nipnTK/articles/${slug}.html`);
const smartGuide = (where: string) => src('SMART Plausibility Check (Oct 2015)', where, SMART_GUIDE);
const enaManual = (where: string) => src('ENA for SMART Manual', where, ENA_MANUAL);

const parseSimpleCsv = (text: string): Record<string, string>[] => {
  const sheet = readText(text);
  const [header, ...rows] = sheet.rows;
  if (!header) return [];
  return rows.map((r) => Object.fromEntries(header.map((k, i) => [k.trim(), (r[i] ?? '').trim()])));
};

const roundTo = (x: number, dp: number): number => Number(x.toFixed(dp));

function must<T>(value: T | null | undefined, label = 'value'): T {
  if (value === null || value === undefined) throw new Error(`Missing expected ${label}`);
  return value;
}

let kabulCache: Record<string, string>[] | null = null;
const kabulRows = () => (kabulCache ??= parseSimpleCsv(kabulCsv));
let dpCache: Record<string, string>[] | null = null;
const dpRows = () => (dpCache ??= parseSimpleCsv(dpEx01Csv));
let flagCache: Record<string, string>[] | null = null;
const flagRows = () => (flagCache ??= parseSimpleCsv(flagEx01Csv));
let wfhzCache: Record<string, string>[] | null = null;
const wfhzRows = () => (wfhzCache ??= parseSimpleCsv(wfhz01Csv));

function evalWfhz01() {
  const rows = wfhzRows().filter((r) => Number(r.flag_wfhz) !== 1 && r.wfhz !== '');
  // Keep the source file's inclusion flags, then use the same case definitions and estimator as the report.
  const children = rows.map((r) => {
    const c = scoreChild(childFrom({ cluster: r.cluster ?? null, oedema: r.oedema === 'y' }));
    c.z.whz = Number(r.wfhz);
    return c;
  });
  const limits = { rule: 'fixed' as const, low: {}, high: {} };
  return {
    gam: rate(children, 'wasting', 'all', limits),
    sam: rate(children, 'wasting', 'severe', limits),
    mam: rate(children, 'wasting', 'moderate', limits),
  };
}

function chi2UpperQuantile(alpha: number, df: number): number {
  let low = 0;
  let high = df;
  while (chi2Upper(high, df) > alpha) high *= 2;
  for (let i = 0; i < 80; i++) {
    const mid = (low + high) / 2;
    if (chi2Upper(mid, df) > alpha) low = mid;
    else high = mid;
  }
  return high;
}

const zChecks: Check[] = [
  {
    id: 'z01',
    claim: 'A boy of 44 days and 50 cm has the height-for-age score from WHO tests.',
    source: anthroTest('test-zscore-length-for-age.R'),
    expected: -3.29,
    run: () => scoreChild(childFrom({ sex: 'boy', ageDays: 44, cm: 50 })).z.haz as number,
  },
  {
    id: 'z02',
    claim: 'A girl of 1,522 days and 17 kg has the weight-for-age score from WHO tests.',
    source: anthroTest('test-zscore-weight-for-age.R'),
    expected: 0.24,
    run: () => scoreChild(childFrom({ sex: 'girl', ageDays: 1522, kg: 17 })).z.waz as number,
  },
  {
    id: 'z03',
    claim: 'A short boy aged 987 days measured lying is adjusted by 0.7 cm.',
    source: anthroTest('test-zscores.R'),
    expected: -6.09,
    run: () =>
      scoreChild(childFrom({ sex: 'boy', ageDays: 987, cm: 72.86, position: 'lying' })).z.haz as number,
  },
  {
    id: 'z04',
    claim: 'The same boy falls beyond the fixed height-for-age limits.',
    source: anthroTest('test-zscores.R'),
    expected: true,
    run: () => {
      const s = scoreChild(childFrom({ sex: 'boy', ageDays: 987, cm: 72.86, position: 'lying' }));
      return beyond(s.z.haz, 'haz', fixedLimits());
    },
  },
  {
    id: 'z05',
    claim: 'An 8-month-old baby recorded standing keeps the recorded length of 60.0 cm.',
    source: anthroTest('test-zscores.R'),
    expected: 60.0,
    unit: 'cm',
    run: () =>
      scoreChild(childFrom({ sex: 'boy', months: 8, cm: 60, position: 'standing' })).cmUsed as number,
  },
  {
    id: 'z06',
    claim: 'The same 8-month-old baby gets height-for-age -4.81.',
    source: anthroTest('test-zscores.R'),
    expected: -4.81,
    tolerance: 0.01,
    toleranceReason: 'Matches the tolerance used in WHO anthro test-zscores.R.',
    run: () => scoreChild(childFrom({ sex: 'boy', months: 8, cm: 60, position: 'standing' })).z.haz as number,
  },
  {
    id: 'z07',
    claim: 'At 9 months, standing adds 0.7 cm to reach 60.7 cm.',
    source: anthroTest('test-zscores.R'),
    expected: 60.7,
    unit: 'cm',
    run: () =>
      scoreChild(childFrom({ sex: 'boy', months: 9, cm: 60, position: 'standing' })).cmUsed as number,
  },
  {
    id: 'z08',
    claim: 'The same 9-month-old baby gets height-for-age -5.02.',
    source: anthroTest('test-zscores.R'),
    expected: -5.02,
    tolerance: 0.01,
    toleranceReason: 'Matches the tolerance used in WHO anthro test-zscores.R.',
    run: () => scoreChild(childFrom({ sex: 'boy', months: 9, cm: 60, position: 'standing' })).z.haz as number,
  },
  {
    id: 'z09',
    claim: 'A 24-month-old girl of 77.5 cm has height-for-age -2.55.',
    source: anthroTest('test-zscores.R'),
    expected: -2.55,
    run: () => scoreChild(childFrom({ sex: 'girl', months: 24, cm: 77.5 })).z.haz as number,
  },
  {
    id: 'z10',
    claim: 'At 730 days standing, 100 cm is adjusted to 100.7 cm.',
    source: anthroTest('test-zscores.R'),
    expected: 100.7,
    unit: 'cm',
    run: () =>
      scoreChild(childFrom({ sex: 'boy', ageDays: 730, cm: 100, position: 'standing' })).cmUsed as number,
  },
  {
    id: 'z11',
    claim: 'At 800 days standing, 100 cm is unchanged.',
    source: anthroTest('test-zscores.R'),
    expected: 100,
    unit: 'cm',
    run: () =>
      scoreChild(childFrom({ sex: 'boy', ageDays: 800, cm: 100, position: 'standing' })).cmUsed as number,
  },
  {
    id: 'z12',
    claim: 'At 730 days lying, 100 cm is unchanged.',
    source: anthroTest('test-zscores.R'),
    expected: 100,
    unit: 'cm',
    run: () =>
      scoreChild(childFrom({ sex: 'boy', ageDays: 730, cm: 100, position: 'lying' })).cmUsed as number,
  },
  {
    id: 'z13',
    claim: 'At 800 days lying, 100 cm is adjusted to 99.3 cm.',
    source: anthroTest('test-zscores.R'),
    expected: 99.3,
    unit: 'cm',
    run: () =>
      scoreChild(childFrom({ sex: 'boy', ageDays: 800, cm: 100, position: 'lying' })).cmUsed as number,
  },
  {
    id: 'z14',
    claim: 'A 1-day-old girl weighing 10.37 kg is beyond the fixed weight-for-age limits.',
    source: anthroTest('test-zscore-weight-for-age.R'),
    expected: true,
    run: () => {
      const s = scoreChild(childFrom({ sex: 'girl', ageDays: 1, kg: 10.37 }));
      return beyond(s.z.waz, 'waz', fixedLimits());
    },
  },
  {
    id: 'z15',
    claim: 'A 1-day-old girl with BMI 25 is beyond the fixed BMI-for-age limits.',
    source: anthroTest('test-zscore-bmi-for-age.R'),
    expected: true,
    run: () => {
      const s = scoreChild(childFrom({ sex: 'girl', ageDays: 1, cm: 50, kg: 6.25 }));
      return beyond(s.z.bmiz, 'bmiz', fixedLimits());
    },
  },
  {
    id: 'z16',
    claim: 'At 60.0 months, weight-for-height is not computed.',
    source: anthroTest('test-zscore-weight-for-lenhei.R'),
    expected: 'none',
    run: () => {
      const s = scoreChild(childFrom({ sex: 'girl', months: 60, kg: 20, cm: 80, position: 'lying' }));
      return s.z.whz === null ? 'none' : String(s.z.whz);
    },
  },
  {
    id: 'z17',
    claim: 'At 59.99 months, weight-for-height is still computed.',
    source: anthroTest('test-zscore-weight-for-lenhei.R'),
    expected: true,
    run: () => {
      const s = scoreChild(childFrom({ sex: 'girl', months: 59.99, kg: 20, cm: 80, position: 'lying' }));
      return s.z.whz !== null;
    },
  },
  {
    id: 'z18',
    claim: 'Swelling of both feet removes the BMI-for-age score.',
    source: anthroTest('test-zscore-bmi-for-age.R'),
    expected: 'none',
    run: () => {
      const s = scoreChild(childFrom({ sex: 'boy', ageDays: 44, kg: 5, cm: 55, oedema: true }));
      return s.z.bmiz === null ? 'none' : String(s.z.bmiz);
    },
  },
  {
    id: 'z19',
    claim: 'WHO table: boys -3 SD weight at 65.0 cm standing height is 5.9 kg.',
    source: src(
      'WHO weight-for-height table (boys 2-5 y)',
      'row 65.0 cm, -3 SD',
      `${WHO_IND}/weight-for-length-height/wfh-boys-2-5-zscores.pdf?sfvrsn=66c3e6fe_9`,
    ),
    expected: 5.9,
    tolerance: 0.05,
    toleranceReason: 'Half of the last printed decimal (0.1 kg).',
    unit: 'kg',
    run: () => sdValue(must(lmsAtHeight('boy', 65.0, 'height')), -3),
  },
  {
    id: 'z20',
    claim: 'WHO table: boys -2 SD weight at 85.0 cm standing height is 10.0 kg.',
    source: src(
      'WHO weight-for-height table (boys 2-5 y)',
      'row 85.0 cm, -2 SD',
      `${WHO_IND}/weight-for-length-height/wfh-boys-2-5-zscores.pdf?sfvrsn=66c3e6fe_9`,
    ),
    expected: 10.0,
    tolerance: 0.05,
    toleranceReason: 'Half of the last printed decimal (0.1 kg).',
    unit: 'kg',
    run: () => sdValue(must(lmsAtHeight('boy', 85.0, 'height')), -2),
  },
  {
    id: 'z21',
    claim: 'WHO table: boys +3 SD weight at 85.0 cm standing height is 15.1 kg.',
    source: src(
      'WHO weight-for-height table (boys 2-5 y)',
      'row 85.0 cm, +3 SD',
      `${WHO_IND}/weight-for-length-height/wfh-boys-2-5-zscores.pdf?sfvrsn=66c3e6fe_9`,
    ),
    expected: 15.1,
    tolerance: 0.05,
    toleranceReason: 'Half of the last printed decimal (0.1 kg).',
    unit: 'kg',
    run: () => sdValue(must(lmsAtHeight('boy', 85.0, 'height')), 3),
  },
  {
    id: 'z22',
    claim: 'WHO table: girls -3 SD weight at 100.0 cm standing height is 11.7 kg.',
    source: src(
      'WHO weight-for-height table (girls 2-5 y)',
      'row 100.0 cm, -3 SD',
      `${WHO_IND}/weight-for-length-height/wfh-girls-2-5-zscores.pdf?sfvrsn=3dc8f085_9`,
    ),
    expected: 11.7,
    tolerance: 0.05,
    toleranceReason: 'Half of the last printed decimal (0.1 kg).',
    unit: 'kg',
    run: () => sdValue(must(lmsAtHeight('girl', 100.0, 'height')), -3),
  },
  {
    id: 'z23',
    claim: 'WHO table: boys -2 SD weight at 45.0 cm lying length is 2.0 kg.',
    source: src(
      'WHO weight-for-length table (boys 0-2 y)',
      'row 45.0 cm, -2 SD',
      `${WHO_IND}/weight-for-length-height/wfl-boys-0-2-zscores.pdf?sfvrsn=f8e6ec4f_9`,
    ),
    expected: 2.0,
    tolerance: 0.05,
    toleranceReason: 'Half of the last printed decimal (0.1 kg).',
    unit: 'kg',
    run: () => sdValue(must(lmsAtHeight('boy', 45.0, 'length')), -2),
  },
  {
    id: 'z24',
    claim: 'WHO table: girls +2 SD weight at 60.0 cm lying length is 7.1 kg.',
    source: src(
      'WHO weight-for-length table (girls 0-2 y)',
      'row 60.0 cm, +2 SD',
      `${WHO_IND}/weight-for-length-height/wfl-girls-0-2-zscores.pdf?sfvrsn=9d1afef2_9`,
    ),
    expected: 7.1,
    tolerance: 0.05,
    toleranceReason: 'Half of the last printed decimal (0.1 kg).',
    unit: 'kg',
    run: () => sdValue(must(lmsAtHeight('girl', 60.0, 'length')), 2),
  },
  {
    id: 'z25',
    claim: 'WHO table: boys -2 SD height at 4 years (day 1,461) is 94.9 cm.',
    source: src(
      'WHO height-for-age table (boys 2-5 y)',
      '4 years, -2 SD',
      `${WHO_IND}/length-height-for-age/hfa_boys_2_5_zscoresba2ba0820f064f4abf5915abac01e894.pdf?sfvrsn=4d77e340_9`,
    ),
    expected: 94.9,
    tolerance: 0.05,
    toleranceReason: 'Half of the last printed decimal (0.1 cm).',
    unit: 'cm',
    run: () => sdValue(must(lmsAt('haz', 'boy', 1461)), -2),
  },
  {
    id: 'z26',
    claim: 'WHO table: girls -2 SD length at 12 months (day 365) is 68.9 cm.',
    source: src(
      'WHO length-for-age table (girls 0-2 y)',
      '12 months, -2 SD',
      `${WHO_IND}/length-height-for-age/lfa_girls_0_2_zscores.pdf?sfvrsn=af7d2671_11`,
    ),
    expected: 68.9,
    tolerance: 0.05,
    toleranceReason: 'Half of the last printed decimal (0.1 cm).',
    unit: 'cm',
    run: () => sdValue(must(lmsAt('haz', 'girl', 365)), -2),
  },
  {
    id: 'z27',
    claim: 'WHO table: boys -3 SD weight at 3 years (day 1,096) is 10.0 kg.',
    source: src(
      'WHO weight-for-age table (boys 0-5 y)',
      '3 years, -3 SD',
      `${WHO_IND}/weight-for-age/wfa-boys-0-5-zscores.pdf?sfvrsn=be07c977_11`,
    ),
    expected: 10.0,
    tolerance: 0.05,
    toleranceReason: 'Half of the last printed decimal (0.1 kg).',
    unit: 'kg',
    run: () => sdValue(must(lmsAt('waz', 'boy', 1096)), -3),
  },
  {
    id: 'z28',
    claim: 'WHO table: girls -2 SD arm circumference at 3 years (day 1,096) is 13.3 cm.',
    source: src(
      'WHO arm-circumference-for-age table (girls 3 mo-5 y)',
      '3 years, -2 SD',
      `${WHO_IND}/arm-circumference-for-age/acfa_girls_3_5_zscores.pdf?sfvrsn=42dfdbfe_10`,
    ),
    expected: 13.3,
    tolerance: 0.05,
    toleranceReason: 'Half of the last printed decimal (0.1 cm).',
    unit: 'cm',
    run: () => sdValue(must(lmsAt('muacz', 'girl', 1096)), -2),
  },
  {
    id: 'z29',
    claim: 'When age and position are both missing, the WHO table switches from length to height at 87 cm.',
    source: src(
      'WHO anthro reference implementation',
      'Weight-for-length and height table selection, join_on_l and join_on_h',
      'https://github.com/WorldHealthOrganization/anthro/blob/b776d8a12b1c97369c748b561159fd2ec4f4db58/R/z-score-weight-for-lenhei.R',
    ),
    expected: 'length, height',
    run: () => [86.9, 87].map((cm) => weightForHeightRow(childFrom({}), cm, 'age').table).join(', '),
  },
];

const columnChecks: Check[] = [
  {
    id: 'c01',
    claim: 'All 873 weight-for-height scores in the Kabul survey match under the 85 cm table rule.',
    source: src('nipnTK Kabul survey', 'dist.ex01.csv, column whz', KABUL_URL),
    expected: 873,
    run: () =>
      kabulRows().filter((r) => {
        const s = scoreChild(
          childFrom({
            sex: Number(r.sex) === 1 ? 'boy' : 'girl',
            months: Number(r.age),
            kg: Number(r.weight),
            cm: Number(r.height),
          }),
          { table: 85 },
        );
        return s.z.whz === Number(r.whz);
      }).length,
  },
  {
    id: 'c02',
    claim: 'With the 87 cm rule fewer Kabul weight-for-height scores agree, showing the table rule matters.',
    source: src('nipnTK Kabul survey', 'dist.ex01.csv, column whz', KABUL_URL),
    expected: 873,
    knownActual: 822,
    knownDifference: 'The 85 cm rule reproduces the column. The 87 cm rule matches 822 of 873.',
    run: () =>
      kabulRows().filter((r) => {
        const s = scoreChild(
          childFrom({
            sex: Number(r.sex) === 1 ? 'boy' : 'girl',
            months: Number(r.age),
            kg: Number(r.weight),
            cm: Number(r.height),
          }),
          { table: 87 },
        );
        return s.z.whz === Number(r.whz);
      }).length,
  },
  {
    id: 'c03',
    claim: 'Largest height-for-age difference against the Kabul file is at most 0.02.',
    source: src('nipnTK Kabul survey', 'dist.ex01.csv, column haz', KABUL_URL),
    expected: 0,
    tolerance: 0.02,
    toleranceReason: 'The file computed scores from whole months without rounding ages to days.',
    run: () =>
      Math.max(
        ...kabulRows().map((r) => {
          const s = scoreChild(
            childFrom({
              sex: Number(r.sex) === 1 ? 'boy' : 'girl',
              months: Number(r.age),
              cm: Number(r.height),
            }),
          );
          return Math.abs((s.z.haz as number) - Number(r.haz));
        }),
      ),
  },
  {
    id: 'c04',
    claim: 'Largest weight-for-age difference against the Kabul file is at most 0.01.',
    source: src('nipnTK Kabul survey', 'dist.ex01.csv, column waz', KABUL_URL),
    expected: 0,
    tolerance: 0.01,
    toleranceReason: 'The file computed scores from whole months without rounding ages to days.',
    run: () =>
      Math.max(
        ...kabulRows().map((r) => {
          const s = scoreChild(
            childFrom({
              sex: Number(r.sex) === 1 ? 'boy' : 'girl',
              months: Number(r.age),
              kg: Number(r.weight),
            }),
          );
          return Math.abs((s.z.waz as number) - Number(r.waz));
        }),
      ),
  },
  {
    id: 'c05',
    claim: '667 arm-circumference-for-age scores match mwana dataset mfaz.01 within 0.002.',
    source: src('mwana dataset mfaz.01', 'column mfaz (667 rows)', MWANA_TEST),
    expected: 0,
    tolerance: 0.002,
    toleranceReason: 'Stored to 3 decimals and calculated from unrounded ages.',
    run: () => {
      let maxDiff = 0;
      for (const r of parseSimpleCsv(mfaz01Csv)) {
        if (!r.mfaz) continue;
        const s = scoreChild(
          childFrom({
            sex: Number(r.sex) === 1 ? 'boy' : 'girl',
            months: Number(r.age),
            muacMm: Number(r.muac),
          }),
          { round: false },
        );
        if (s.z.muacz !== null) maxDiff = Math.max(maxDiff, Math.abs(s.z.muacz - Number(r.mfaz)));
      }
      return maxDiff;
    },
  },
  {
    id: 'c06',
    claim: '303 arm-circumference-for-age scores match mwana dataset mfaz.02 within 0.002.',
    source: src('mwana dataset mfaz.02', 'column mfaz (303 rows)', MWANA_TEST),
    expected: 0,
    tolerance: 0.002,
    toleranceReason: 'Stored to 3 decimals and calculated from unrounded ages.',
    run: () => {
      let maxDiff = 0;
      for (const r of parseSimpleCsv(mfaz02Csv)) {
        if (!r.mfaz) continue;
        const s = scoreChild(
          childFrom({
            sex: Number(r.sex) === 1 ? 'boy' : 'girl',
            months: Number(r.age),
            muacMm: Number(r.muac),
          }),
          { round: false },
        );
        if (s.z.muacz !== null) maxDiff = Math.max(maxDiff, Math.abs(s.z.muacz - Number(r.mfaz)));
      }
      return maxDiff;
    },
  },
  {
    id: 'c07',
    claim: '2,000 invented children match WHO R anthro across all five z-scores.',
    source: src(
      'R WebAssembly oracle (WHO anthro)',
      '2,000 deterministic children, excluding the lying-minus-0.7 binary floor boundary',
      ORACLE_URL,
    ),
    expected: 0,
    run: () => {
      const kids = inventedChildren(2000, 202601);
      if (hashChildren(kids) !== oracleZscores.hash) throw new Error('Oracle input hash mismatch');
      let diffs = 0;
      kids.forEach((c, i) => {
        const ours = scoreChild(c).z;
        const expected = oracleZscores.scores[i] as (number | null)[];
        const vals = [ours.haz, ours.waz, ours.whz, ours.bmiz, ours.muacz];
        for (let k = 0; k < 5; k++) {
          if (vals[k] !== null && expected[k] !== null && vals[k] !== expected[k]) diffs++;
        }
      });
      return diffs;
    },
  },
  {
    id: 'c08',
    claim: 'The same 2,000 invented children have missing z-scores in the exact same places as WHO R anthro.',
    source: src('R WebAssembly oracle (WHO anthro)', 'missingness across 10,000 score slots', ORACLE_URL),
    expected: 0,
    run: () => {
      const kids = inventedChildren(2000, 202601);
      if (hashChildren(kids) !== oracleZscores.hash) throw new Error('Oracle input hash mismatch');
      let diffs = 0;
      kids.forEach((c, i) => {
        const ours = scoreChild(c).z;
        const expected = oracleZscores.scores[i] as (number | null)[];
        const vals = [ours.haz, ours.waz, ours.whz, ours.bmiz, ours.muacz];
        for (let k = 0; k < 5; k++) {
          if ((vals[k] === null) !== (expected[k] === null)) diffs++;
        }
      });
      return diffs;
    },
  },
];

const digitChecks: Check[] = [
  {
    id: 'd01',
    claim: 'Weight digit preference score in the West Africa example is 11.86.',
    source: nipnArticle('dp', 'dp.ex01 weight'),
    expected: 11.86,
    run: () =>
      roundTo(
        must(
          lastDigits(
            dpRows().map((r) => Number(r.wt)),
            'tenth',
          ),
        ).score,
        2,
      ),
  },
  {
    id: 'd02',
    claim: 'Height digit preference score in the West Africa example is 22.77.',
    source: nipnArticle('dp', 'dp.ex01 height'),
    expected: 22.77,
    run: () =>
      roundTo(
        must(
          lastDigits(
            dpRows().map((r) => Number(r.ht)),
            'tenth',
          ),
        ).score,
        2,
      ),
  },
  {
    id: 'd03',
    claim: 'Arm circumference digit preference score in Kabul is 13.08.',
    source: nipnArticle('dp', 'dist.ex01 muac'),
    expected: 13.08,
    run: () =>
      roundTo(
        must(
          lastDigits(
            kabulRows().map((r) => Number(r.muac)),
            'whole',
          ),
        ).score,
        2,
      ),
  },
  ...(
    [
      ['d04', 'muac', 'arm circumference', 0.0525],
      ['d05', 'haz', 'height-for-age', 0.3074],
      ['d06', 'waz', 'weight-for-age', -0.0128],
      ['d07', 'whz', 'weight-for-height', 0.0823],
    ] as const
  ).map(([id, col, label, expected]) => ({
    id,
    claim: `Skewness of Kabul ${label} matches nipnTK (${expected}).`,
    source: nipnArticle('ad', `dist.ex01 ${col} skewness`),
    expected,
    run: () => roundTo(must(moments(kabulRows().map((r) => Number(r[col])))).skew, 4),
  })),
  ...(
    [
      ['d08', 'muac', 'arm circumference', -0.2412],
      ['d09', 'haz', 'height-for-age', 0.2074],
      ['d10', 'waz', 'weight-for-age', 0.1805],
      ['d11', 'whz', 'weight-for-height', 0.7528],
    ] as const
  ).map(([id, col, label, expected]) => ({
    id,
    claim: `Excess kurtosis of Kabul ${label} matches nipnTK (${expected}).`,
    source: nipnArticle('ad', `dist.ex01 ${col} kurtosis`),
    expected,
    run: () => roundTo(must(moments(kabulRows().map((r) => Number(r[col])))).excessKurtosis, 4),
  })),
  {
    id: 'd12',
    claim: 'Standard error of skewness for 873 children is 0.0828.',
    source: nipnArticle('ad', 'standard error of skewness, n = 873'),
    expected: 0.0828,
    run: () => roundTo(skewStandardError(873), 4),
  },
  {
    id: 'd13',
    claim: 'Sex ratio chi-square against census share (438 boys, 435 girls) is 0.5225.',
    source: nipnArticle('sr', 'sexRatioTest with continuity correction'),
    expected: 0.5225,
    run: () => roundTo(twoGroupTest(438, 435, 2.658 / 5.166, { continuity: true }).chi2, 4),
  },
  {
    id: 'd14',
    claim: 'Sex ratio p value against census share is 0.4698.',
    source: nipnArticle('sr', 'sexRatioTest p value'),
    expected: 0.4698,
    run: () => roundTo(twoGroupTest(438, 435, 2.658 / 5.166, { continuity: true }).p, 4),
  },
  {
    id: 'd15',
    claim: 'Age ratio chi-square (405 younger, 468 older) is 0.0531.',
    source: nipnArticle('as', 'ageRatioTest with continuity correction'),
    expected: 0.0531,
    run: () =>
      roundTo(
        twoGroupTest(405, 468, YOUNGER_TO_OLDER / (1 + YOUNGER_TO_OLDER), { continuity: true }).chi2,
        4,
      ),
  },
  {
    id: 'd16',
    claim: 'Age ratio p value (405 younger, 468 older) is 0.8178.',
    source: nipnArticle('as', 'ageRatioTest p value'),
    expected: 0.8178,
    run: () =>
      roundTo(twoGroupTest(405, 468, YOUNGER_TO_OLDER / (1 + YOUNGER_TO_OLDER), { continuity: true }).p, 4),
  },
  {
    id: 'd17',
    claim: 'Sex ratio p value for the SMART demonstration survey (229 boys, 212 girls) is 0.418.',
    source: smartGuide('p. 14'),
    expected: 0.418,
    run: () => roundTo(twoGroupTest(229, 212, 0.5).p, 3),
  },
  {
    id: 'd18',
    claim: 'Age ratio p value for the SMART demonstration survey (200 younger, 241 older) is 0.802.',
    source: smartGuide('p. 14'),
    expected: 0.802,
    run: () => roundTo(twoGroupTest(200, 241, YOUNGER_TO_OLDER / (1 + YOUNGER_TO_OLDER)).p, 3),
  },
  {
    id: 'd19',
    claim: 'Out of 441 children, 102.3 are expected in the 6-17 month band.',
    source: smartGuide('p. 13'),
    expected: 102.3,
    tolerance: 0.05,
    toleranceReason: 'Half of the last printed decimal (0.1 child).',
    run: () => must(expectedAges(441)[0]).expected,
  },
  {
    id: 'd20',
    claim: 'Out of 441 children, 47.1 are expected in the 54-59 month band.',
    source: smartGuide('p. 13'),
    expected: 47.1,
    tolerance: 0.05,
    toleranceReason: 'Half of the last printed decimal (0.1 child).',
    run: () => must(expectedAges(441)[4]).expected,
  },
  {
    id: 'd21',
    claim: 'Five-band age test for all children (80, 120, 109, 85, 47) gives p = 0.020.',
    source: smartGuide('p. 14'),
    expected: 0.02,
    run: () => roundTo(ageGroupTest([80, 120, 109, 85, 47]).p, 3),
  },
  {
    id: 'd22',
    claim: 'Five-band age test for boys (39, 70, 61, 37, 22) gives p = 0.003.',
    source: smartGuide('p. 14'),
    expected: 0.003,
    run: () => roundTo(ageGroupTest([39, 70, 61, 37, 22]).p, 3),
  },
  {
    id: 'd23',
    claim: 'Five-band age test for girls (41, 50, 48, 48, 25) gives p = 0.762.',
    source: smartGuide('p. 14'),
    expected: 0.762,
    run: () => roundTo(ageGroupTest([41, 50, 48, 48, 25]).p, 3),
  },
  {
    id: 'd24',
    claim: '60 invented samples match R nipnTK on digit score, skewness and kurtosis.',
    source: src('R WebAssembly oracle (nipnTK)', '60 deterministic samples', ORACLE_URL),
    expected: 0,
    tolerance: 1e-9,
    toleranceReason: 'R oracle output is printed to 15 significant digits.',
    run: () => {
      const samples = inventedSamples(60, 202603);
      if (hashSamples(samples) !== oracleNipntk.hash) throw new Error('Oracle input hash mismatch');
      let maxDiff = 0;
      for (const row of oracleNipntk.rows as [number, number, number, number][]) {
        const [sid, rdps, rs, rk] = row;
        const s = must(samples[sid]);
        const d = must(lastDigits(s.heights, 'tenth'));
        const m = must(moments(s.zValues));
        maxDiff = Math.max(
          maxDiff,
          Math.abs(roundTo(d.score, 2) - rdps),
          Math.abs(m.skew - rs),
          Math.abs(m.excessKurtosis - rk),
        );
      }
      return maxDiff;
    },
  },
];

function flagCounts() {
  const rows = flagRows();
  const num = (s: string | undefined) => (s === undefined || s === '' || s === 'NA' ? null : Number(s));
  const fixed = fixedLimits();
  const zs = rows.map((r) => ({ haz: num(r.haz), waz: num(r.waz), whz: num(r.whz) }));
  const smart = surveyLimits(
    zs.map((z) => {
      const child = scoreChild(childFrom({}));
      Object.assign(child.z, z);
      return child;
    }),
  );
  const code = (z: { haz: number | null; waz: number | null; whz: number | null }, lim: typeof fixed) =>
    (beyond(z.haz, 'haz', lim) ? 1 : 0) +
    (beyond(z.whz, 'whz', lim) ? 2 : 0) +
    (beyond(z.waz, 'waz', lim) ? 4 : 0);
  const count = (lim: typeof fixed) => {
    const out = new Map<number, number>();
    for (const z of zs) {
      const c = code(z, lim);
      out.set(c, (out.get(c) ?? 0) + 1);
    }
    return out;
  };
  return { who: count(fixed), smart: count(smart), total: zs.length };
}

const demoPoints = () =>
  pointsFor('flagged', 2.7) +
  pointsFor('sexRatio', 0.418) +
  pointsFor('ageRatio', 0.802) +
  pointsFor('digitsWeight', 4) +
  pointsFor('digitsHeight', 11) +
  pointsFor('digitsMuac', 11) +
  pointsFor('spread', 1.11) +
  pointsFor('skew', -0.25) +
  pointsFor('kurtosis', -0.25) +
  pointsFor('clumping', 0.239);

const limitChecks: Check[] = [
  {
    id: 'l01',
    claim: 'In the 786-row flagging example, 35 children fall beyond the fixed limits.',
    source: nipnArticle('flagging', 'flag.ex01 WHO limits total'),
    expected: 35,
    run: () => {
      const { who, total } = flagCounts();
      return total - (who.get(0) ?? 0);
    },
  },
  {
    id: 'l02',
    claim: 'Of those, 9 fall beyond fixed limits on height-for-age only.',
    source: nipnArticle('flagging', 'flag.ex01 WHO code 1'),
    expected: 9,
    run: () => flagCounts().who.get(1) ?? 0,
  },
  {
    id: 'l03',
    claim: 'Of those, 12 fall beyond fixed limits on weight-for-height only.',
    source: nipnArticle('flagging', 'flag.ex01 WHO code 2'),
    expected: 12,
    run: () => flagCounts().who.get(2) ?? 0,
  },
  {
    id: 'l04',
    claim: 'In the same 786 rows, 126 children fall beyond limits around the survey average.',
    source: nipnArticle('flagging', 'flag.ex01 SMART limits total'),
    expected: 126,
    run: () => {
      const { smart, total } = flagCounts();
      return total - (smart.get(0) ?? 0);
    },
  },
  {
    id: 'l05',
    claim: 'Of those, 59 fall beyond survey-average limits on height-for-age only.',
    source: nipnArticle('flagging', 'flag.ex01 SMART code 1'),
    expected: 59,
    run: () => flagCounts().smart.get(1) ?? 0,
  },
  {
    id: 'l06',
    claim: 'Of those, 4 fall beyond survey-average limits on all three indices.',
    source: nipnArticle('flagging', 'flag.ex01 SMART code 7'),
    expected: 4,
    run: () => flagCounts().smart.get(7) ?? 0,
  },
  {
    id: 'l07',
    claim: 'The ten checks give 16 points for the SMART demonstration survey.',
    source: smartGuide('p. 6 summary table'),
    expected: 16,
    run: () => demoPoints(),
  },
  {
    id: 'l08',
    claim: 'Sixteen points falls in the acceptable band.',
    source: smartGuide('p. 6 summary table'),
    expected: 'acceptable',
    run: () => bandFor(demoPoints()),
  },
  {
    id: 'l09',
    claim: 'At a 3 SD cut and spread 1.0, 1 child in 741 is cut on one side by chance.',
    source: smartGuide('pp. 8-9'),
    expected: 741,
    run: () => Math.round(1 / normalCdf(-3 / 1.0)),
  },
  {
    id: 'l10',
    claim: 'At a 3 SD cut and spread 1.1, 1 child in 313 is cut on one side by chance.',
    source: smartGuide('pp. 8-9'),
    expected: 313,
    run: () => Math.round(1 / normalCdf(-3 / 1.1)),
  },
  {
    id: 'l11',
    claim: 'At a 3 SD cut and spread 1.2, 1 child in 161 is cut on one side by chance.',
    source: smartGuide('pp. 8-9'),
    expected: 161,
    run: () => Math.round(1 / normalCdf(-3 / 1.2)),
  },
  {
    id: 'l12',
    claim: 'At a 3.5 SD cut and spread 1.1, 1 child in 1,367 is cut on one side by chance.',
    source: smartGuide('pp. 8-9'),
    expected: 1367,
    run: () => Math.round(1 / normalCdf(-3.5 / 1.1)),
  },
  {
    id: 'l13',
    claim: 'Calculated wasting rate from mean -1.12 and spread 1.55 is 28.5%.',
    source: smartGuide('p. 18'),
    expected: 28.5,
    unit: '%',
    run: () => roundTo(rateFromSpread(-1.12, 1.55, -2) * 100, 1),
  },
  {
    id: 'l14',
    claim: 'With spread set to 1.0, the same mean (-1.12) gives 18.9%.',
    source: smartGuide('p. 17'),
    expected: 18.9,
    unit: '%',
    run: () => roundTo(rateFromSpread(-1.12, 1.0, -2) * 100, 1),
  },
  {
    id: 'l15',
    claim: 'Calculated rate from mean -1.15 and spread 1.20 is 24.0% (23.9% from rounded inputs).',
    source: smartGuide('p. 18'),
    expected: 24.0,
    tolerance: 0.15,
    toleranceReason:
      'Mean and SD are printed to 2 decimals, which moves the rate by up to 0.15 points; ours is 23.9%.',
    unit: '%',
    run: () => roundTo(rateFromSpread(-1.15, 1.2, -2) * 100, 1),
  },
  {
    id: 'l16',
    claim: 'Calculated rate from mean -1.17 and spread 1.11 is 22.8% (22.7% from rounded inputs).',
    source: smartGuide('p. 18'),
    expected: 22.8,
    tolerance: 0.15,
    toleranceReason:
      'Mean and SD are printed to 2 decimals, which moves the rate by up to 0.15 points; ours is 22.7%.',
    unit: '%',
    run: () => roundTo(rateFromSpread(-1.17, 1.11, -2) * 100, 1),
  },
  {
    id: 'l17',
    claim: 'Index of dispersion 1.16 across 33 clusters gives p near 0.239.',
    source: smartGuide('p. 23 (33 clusters is our inference fitting all six printed pairs)'),
    expected: 0.239,
    tolerance: 0.007,
    toleranceReason:
      'Index is printed to 2 decimals, moving p by up to 0.006 (ours 0.245); 33 clusters is inferred.',
    run: () => roundTo(dispersionP(1.16, 33), 3),
  },
  {
    id: 'l18',
    claim: 'Index of dispersion 1.79 across 33 clusters gives p near 0.004.',
    source: smartGuide('p. 23 (33 clusters is our inference fitting all six printed pairs)'),
    expected: 0.004,
    tolerance: 0.001,
    toleranceReason: 'Index is printed to 2 decimals; 33 clusters is inferred.',
    run: () => roundTo(dispersionP(1.79, 33), 3),
  },
  {
    id: 'l19',
    claim: 'A wasting rate of 7.4% is classified as medium by de Onis et al. 2019.',
    source: src('de Onis et al. 2019', 'Table 1', DE_ONIS),
    expected: 'medium',
    run: () => severityClass('wasting', 7.4),
  },
];

const ratioTriples: readonly [string, number, number, number][] = [
  ['r01', 0.0, 0.8, 70.2],
  ['r02', 0.0, 1.0, 16.9],
  ['r03', 0.0, 1.2, 7.7],
  ['r04', -0.7, 0.8, 25.8],
  ['r05', -0.7, 1.0, 9.0],
  ['r06', -0.7, 1.2, 5.0],
  ['r07', -1.4, 0.8, 10.0],
  ['r08', -1.4, 1.0, 5.0],
  ['r09', -1.4, 1.2, 3.4],
  ['r10', -2.0, 0.8, 4.7],
  ['r11', -2.0, 1.0, 3.2],
  ['r12', -2.0, 1.2, 2.5],
];

const ratioChecks: Check[] = ratioTriples.map(([id, m, s, expected]) => ({
  id,
  claim: `With average ${m.toFixed(1)} and spread ${s.toFixed(1)} there are ${expected.toFixed(1)} wasted children for each severely wasted one.`,
  source: smartGuide('p. 25, Table 2'),
  expected,
  run: () => roundTo(rateFromSpread(m, s, -2) / rateFromSpread(m, s, -3), 1),
}));

const rateChecks: Check[] = [
  {
    id: 'e01',
    claim: 'In the 303-row cluster survey (wfhz.01), 22 children are wasted.',
    source: src('mwana test suite', 'test-prev-wasting-wfhz.R, wfhz.01', MWANA_TEST),
    expected: 22,
    run: () => must(evalWfhz01().gam).cases,
  },
  {
    id: 'e02',
    claim: 'Wasting rate in wfhz.01 is 7.4%.',
    source: src('mwana test suite', 'test-prev-wasting-wfhz.R, wfhz.01', MWANA_TEST),
    expected: 7.4,
    unit: '%',
    run: () => roundTo(must(evalWfhz01().gam).rate * 100, 1),
  },
  {
    id: 'e03',
    claim: 'Older linear lower limit for wfhz.01 wasting is 3.5%.',
    source: src('mwana test suite', 'test-prev-wasting-wfhz.R, wfhz.01', MWANA_TEST),
    expected: 3.5,
    unit: '%',
    run: () => roundTo(must(must(evalWfhz01().gam).linear)[0] * 100, 1),
  },
  {
    id: 'e04',
    claim: 'Older linear upper limit for wfhz.01 wasting is 11.3%.',
    source: src('mwana test suite', 'test-prev-wasting-wfhz.R, wfhz.01', MWANA_TEST),
    expected: 11.3,
    unit: '%',
    run: () => roundTo(must(must(evalWfhz01().gam).linear)[1] * 100, 1),
  },
  {
    id: 'e05',
    claim: 'Severe wasting rate in wfhz.01 is 0.3%.',
    source: src('mwana test suite', 'test-prev-wasting-wfhz.R, wfhz.01', MWANA_TEST),
    expected: 0.3,
    unit: '%',
    run: () => roundTo(must(evalWfhz01().sam).rate * 100, 1),
  },
  {
    id: 'e06',
    claim: 'Older linear lower limit for severe wasting in wfhz.01 goes below zero (-0.3%).',
    source: src('mwana test suite', 'test-prev-wasting-wfhz.R, wfhz.01', MWANA_TEST),
    expected: -0.3,
    unit: '%',
    run: () => roundTo(must(must(evalWfhz01().sam).linear)[0] * 100, 1),
  },
  {
    id: 'e07',
    claim: 'Older linear upper limit for severe wasting in wfhz.01 is 1.0%.',
    source: src('mwana test suite', 'test-prev-wasting-wfhz.R, wfhz.01', MWANA_TEST),
    expected: 1.0,
    unit: '%',
    run: () => roundTo(must(must(evalWfhz01().sam).linear)[1] * 100, 1),
  },
  {
    id: 'e08',
    claim: 'Moderate wasting rate in wfhz.01 is 7.0%.',
    source: src('mwana test suite', 'test-prev-wasting-wfhz.R, wfhz.01', MWANA_TEST),
    expected: 7.0,
    unit: '%',
    run: () => roundTo(must(evalWfhz01().mam).rate * 100, 1),
  },
  {
    id: 'e09',
    claim: 'Older linear lower limit for moderate wasting in wfhz.01 is 3.1%.',
    source: src('mwana test suite', 'test-prev-wasting-wfhz.R, wfhz.01', MWANA_TEST),
    expected: 3.1,
    unit: '%',
    run: () => roundTo(must(must(evalWfhz01().mam).linear)[0] * 100, 1),
  },
  {
    id: 'e10',
    claim: 'Older linear upper limit for moderate wasting in wfhz.01 is 11.0%.',
    source: src('mwana test suite', 'test-prev-wasting-wfhz.R, wfhz.01', MWANA_TEST),
    expected: 11.0,
    unit: '%',
    run: () => roundTo(must(must(evalWfhz01().mam).linear)[1] * 100, 1),
  },
  {
    id: 'e11',
    claim:
      '200 invented stratified cluster surveys match R survey on rate, standard error and design effect.',
    source: src('R WebAssembly oracle (survey)', '200 surveys x all/boys/girls', ORACLE_URL),
    expected: 0,
    tolerance: 1e-9,
    toleranceReason: 'R oracle output is printed to 15 significant digits.',
    run: () => {
      const surveys = inventedSurveys(200, 202602);
      if (hashSurveys(surveys) !== oracleSurveys.hash) throw new Error('Oracle input hash mismatch');
      let maxDiff = 0;
      for (const row of oracleSurveys.rows as (number | null)[][]) {
        const sid = row[0] ?? null;
        const g = row[1] ?? null;
        const rr = row[2] ?? null;
        const rse = row[3] ?? null;
        const rdeff = row[4] ?? null;
        const rdf = row[9] ?? null;
        if (sid === null || g === null || rr === null || rr === 0 || rr === 1 || rdf === null) continue;
        const s = must(surveys[sid]);
        const e = must(
          estimate(
            s.rows.map((x) => ({
              ...x,
              inDomain: g === 0 || (g === 1 ? x.sex === 'boy' : x.sex === 'girl'),
            })),
          ),
        );
        maxDiff = Math.max(
          maxDiff,
          Math.abs(e.rate - rr),
          Math.abs(e.se - (rse ?? 0)),
          Math.abs((e.deff ?? 0) - (rdeff ?? 0)),
        );
      }
      return maxDiff;
    },
  },
  {
    id: 'e12',
    claim: 'The same 200 surveys match R survey on both logit and linear 95% ranges.',
    source: src('R WebAssembly oracle (survey)', '200 surveys x all/boys/girls (df > 1)', ORACLE_URL),
    expected: 0,
    tolerance: 1e-6,
    toleranceReason:
      'R t-quantiles and ours agree past the 8th digit; surveys with df 1 are left out because we refuse a range there.',
    run: () => {
      const surveys = inventedSurveys(200, 202602);
      if (hashSurveys(surveys) !== oracleSurveys.hash) throw new Error('Oracle input hash mismatch');
      let maxDiff = 0;
      for (const row of oracleSurveys.rows as (number | null)[][]) {
        const sid = row[0] ?? null;
        const g = row[1] ?? null;
        const rr = row[2] ?? null;
        const rll = row[5] ?? null;
        const rul = row[6] ?? null;
        const rl1 = row[7] ?? null;
        const rl2 = row[8] ?? null;
        const rdf = row[9] ?? null;
        if (sid === null || g === null || rr === null || rr === 0 || rr === 1 || rdf === null || rdf <= 1)
          continue;
        const s = must(surveys[sid]);
        const e = must(
          estimate(
            s.rows.map((x) => ({
              ...x,
              inDomain: g === 0 || (g === 1 ? x.sex === 'boy' : x.sex === 'girl'),
            })),
          ),
        );
        if (!e.interval || !e.linear) continue;
        maxDiff = Math.max(
          maxDiff,
          Math.abs(e.interval[0] - (rll ?? 0)),
          Math.abs(e.interval[1] - (rul ?? 0)),
          Math.abs(e.linear[0] - (rl1 ?? 0)),
          Math.abs(e.linear[1] - (rl2 ?? 0)),
        );
      }
      return maxDiff;
    },
  },
  {
    id: 'e13',
    claim: 'Student t quantile at 0.975 with 29 degrees of freedom is 2.045.',
    source: src('NIST/SEMATECH Engineering Statistics Handbook', 'Section 1.3.6.7.2, df = 29', NIST_T),
    expected: 2.045,
    tolerance: 0.0005,
    toleranceReason: 'Half of the last printed decimal (0.001).',
    run: () => tQuantile(0.975, 29),
  },
  {
    id: 'e14',
    claim: 'Chi-square upper 5% point with 9 degrees of freedom is 16.919.',
    source: src('NIST/SEMATECH Engineering Statistics Handbook', 'Section 1.3.6.7.4, df = 9', NIST_CHI2),
    expected: 16.919,
    tolerance: 0.0005,
    toleranceReason: 'Half of the last printed decimal (0.001).',
    run: () => chi2UpperQuantile(0.05, 9),
  },
];

const sampleSizeChecks: Check[] = [
  {
    id: 's01',
    claim: 'A cluster survey expecting 12% (+/- 3%), DEFF 1.6, 30 clusters needs 785 children.',
    source: enaManual('Annex 3, answer to exercise 2.2, printed p. 66'),
    expected: 785,
    run: () => sampleForRate({ rate: 12, margin: 3, deff: 1.6, clusters: 30 }),
  },
  {
    id: 's02',
    claim: 'For those 785 children (household size 6, 18% under five, 5% refusal), visit 850 households.',
    source: enaManual('Annex 3, answer to exercise 2.2, printed p. 66'),
    expected: 850,
    run: () => households({ children: 785, householdSize: 6, shareUnderFive: 18, nonResponse: 5 }),
  },
  {
    id: 's03',
    claim: 'A small camp of 2,000 people (21% under five) expecting 17% (+/- 4%) needs 179 children.',
    source: enaManual('Annex 3, answer to exercise 2.3, printed p. 66'),
    expected: 179,
    run: () => sampleForRate({ rate: 17, margin: 4, population: childrenInArea(2000, 21) }),
  },
  {
    id: 's04',
    claim: 'For those 179 children (household size 5.1, 21% under five, 4% refusal), visit 193 households.',
    source: enaManual('Annex 3, answer to exercise 2.3, printed p. 66'),
    expected: 193,
    run: () => households({ children: 179, householdSize: 5.1, shareUnderFive: 21, nonResponse: 4 }),
  },
  {
    id: 's05',
    claim:
      'A mortality survey (1.6 +/- 0.5 per 10,000/day, DEFF 1.3, 95 days, 30 clusters) needs 3,663 people.',
    source: enaManual('Annex 3, answer to exercise 2.4, printed p. 66'),
    expected: 3663,
    run: () => sampleForDeaths({ ratePer10000PerDay: 1.6, margin: 0.5, days: 95, deff: 1.3, clusters: 30 }),
  },
  {
    id: 's06',
    claim: 'For those 3,663 people (household size 6, 4% refusal), visit 636 households.',
    source: enaManual('Annex 3, answer to exercise 2.4, printed p. 66'),
    expected: 636,
    run: () => householdsFromPersons({ persons: 3663, householdSize: 6, nonResponse: 4 }),
  },
  {
    id: 's07',
    claim: '483 children (household size 5.5, 18% under five) correspond to 542 households.',
    source: enaManual('Annex 2, printed p. 65'),
    expected: 542,
    run: () => households({ children: 483, householdSize: 5.5, shareUnderFive: 18 }),
  },
  {
    id: 's08',
    claim: 'Household size 5.5 with 18% under five gives 0.891 children aged 6-59 months per household.',
    source: enaManual('Annex 2, printed p. 64'),
    expected: 0.891,
    run: () => roundTo(childrenPerHousehold(5.5, 18), 3),
  },
];

export const groups: Group[] = [
  {
    id: 'zscores',
    title: 'Z-scores and WHO tables',
    about:
      'Checks single-child LMS calculations, position adjustments, age cut-offs and WHO printed table points.',
    checks: zChecks,
  },
  {
    id: 'columns',
    title: 'Whole columns from other programs',
    about:
      'Checks full z-score columns against Kabul, mwana datasets and WHO R anthro on 2,000 invented children.',
    checks: columnChecks,
  },
  {
    id: 'digits',
    title: 'Last digits, shape and balance',
    about:
      'Checks digit preference scores, skewness, excess kurtosis, sex and age ratios against nipnTK and the SMART guide.',
    checks: digitChecks,
  },
  {
    id: 'limits',
    title: 'Limits, points and severity bands',
    about:
      'Checks fixed and survey-average flagging counts, total plausibility points, tail counts and severity classes.',
    checks: limitChecks,
  },
  {
    id: 'ratios',
    title: 'Severe among all wasted',
    about:
      'Reproduces 12 cells of the SMART guide ratio table linking mean and spread to total-over-severe wasting.',
    checks: ratioChecks,
  },
  {
    id: 'rates',
    title: 'Rates, cluster intervals and quantiles',
    about:
      'Checks cluster-adjusted prevalence, linear and logit intervals, design effect and distribution quantiles.',
    checks: rateChecks,
  },
  {
    id: 'samplesize',
    title: 'Sample size planner',
    about:
      'Reproduces every worked nutrition, small-camp, mortality and household example from the ENA manual.',
    checks: sampleSizeChecks,
  },
];

export const wholeSets = recordedSets;
