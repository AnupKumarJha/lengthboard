// SPDX-License-Identifier: GPL-3.0-or-later
// Compares Lengthboard's compiled library against fetched non-commercial/official files (set1-set6)
// and writes only summary counts and maximum differences to data/checks/sets.json.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ageInDays,
  beyond,
  childFrom,
  estimate,
  fixedLimits,
  lmsAt,
  lmsAtHeight,
  scoreChild,
  sdValue,
} from '../../lib/index.js';
import { verifyOrFetch } from './fetch.mjs';

const ROOT = resolve(import.meta.dirname, '../..');
const FETCHED = resolve(ROOT, 'data/fetched');
const CSV_DIR = resolve(FETCHED, 'csv');
const TXT_DIR = resolve(FETCHED, 'who-txt');
mkdirSync(CSV_DIR, { recursive: true });
mkdirSync(TXT_DIR, { recursive: true });

await verifyOrFetch();

// Convert .dta and .rda to local CSVs in data/fetched/csv/ if missing.
if (!existsSync(resolve(CSV_DIR, 'mysurvey_z_st.csv')) || !existsSync(resolve(CSV_DIR, 'anthro.02.csv'))) {
  const py = `
import pandas as pd, rdata, pathlib
f = pathlib.Path(${JSON.stringify(FETCHED)})
c = pathlib.Path(${JSON.stringify(CSV_DIR)})
pd.read_stata(f / 'mysurvey_z_st.dta').to_csv(c / 'mysurvey_z_st.csv', index=False)
parsed = rdata.parser.parse_file(f / 'anthro.02.rda')
converted = rdata.conversion.convert(parsed)
next(iter(converted.values())).to_csv(c / 'anthro.02.csv', index=False)
`;
  execFileSync('uv', ['run', '--python', '3.13', '--with', 'pandas', '--with', 'rdata', 'python3', '-c', py], {
    stdio: 'inherit',
  });
}

// Extract text from the 12 WHO PDF tables if missing.
const pdfs = readdirSync(resolve(FETCHED, 'who-tables')).filter((f) => f.endsWith('.pdf'));
if (readdirSync(TXT_DIR).filter((f) => f.endsWith('.txt')).length < pdfs.length) {
  const py = `
import pypdf, pathlib
src = pathlib.Path(${JSON.stringify(resolve(FETCHED, 'who-tables'))})
dst = pathlib.Path(${JSON.stringify(TXT_DIR)})
for p in sorted(src.glob('*.pdf')):
    r = pypdf.PdfReader(p)
    (dst / (p.stem + '.txt')).write_text('\\n'.join(page.extract_text() or '' for page in r.pages), 'utf8')
`;
  execFileSync('uv', ['run', '--python', '3.13', '--with', 'pypdf', 'python3', '-c', py], {
    stdio: 'inherit',
  });
}

const parseCsv = (file) => {
  const [h, ...rows] = readFileSync(file, 'utf8')
    .trim()
    .split(/\r?\n/)
    .map((l) => l.split(','));
  return rows.map((v) => Object.fromEntries(h.map((k, i) => [k, v[i] ?? ''])));
};
const num = (s) => (s === undefined || s === '' || s === '.' || s === 'NA' ? null : Number(s));
const f4 = (x) => (x === null ? null : Math.round(x * 1e4) / 1e4);

// set1: Official z-scores for 498 children
const zFile = parseCsv(resolve(CSV_DIR, 'mysurvey_z_st.csv'));
const zMap = [
  ['haz', '_zlen'],
  ['waz', '_zwei'],
  ['whz', '_zwfl'],
  ['bmiz', '_zbmi'],
  ['muacz', '_zac'],
];
const kids = zFile.map((r) => {
  const pos = /^l$/i.test(r.measure) ? 'lying' : /^h$/i.test(r.measure) ? 'standing' : null;
  const muacCm = f4(num(r.muac));
  const c = childFrom({
    row: Number(r.id),
    sex: Number(r.gender) === 1 ? 'boy' : Number(r.gender) === 2 ? 'girl' : null,
    months: f4(num(r.agemons)),
    kg: f4(num(r.weight)),
    cm: f4(num(r.height)),
    muacMm: muacCm === null ? null : muacCm * 10,
    position: pos,
    oedema: r.oedema === 'y',
    weighting: num(r.sw) ?? Number.NaN,
  });
  return { scored: scoreChild(c), r, weight: num(r.sw) };
});

const perIndex = {};
let set1Equal = 0;
let set1Total = 0;
let set1Max = 0;
let over60 = 0;
for (const k of kids) {
  if (k.scored.months !== null && k.scored.months >= 60) over60++;
  for (const [oursKey, fileKey] of zMap) {
    perIndex[oursKey] ??= { compared: 0, equal: 0 };
    const expected = num(k.r[fileKey]);
    const actual = k.scored.z[oursKey];
    if (expected !== null && actual !== null) {
      perIndex[oursKey].compared++;
      set1Total++;
      const d = Math.abs(expected - actual);
      set1Max = Math.max(set1Max, d);
      if (d <= 0.0051) {
        perIndex[oursKey].equal++;
        set1Equal++;
      }
    }
  }
}

// set2: Official prevalence (21 groups x 4 indices x 6 cuts x 5 stats)
const prevRows = parseCsv(resolve(FETCHED, 'mysurvey_prev_st.csv'));
const fixed = fixedLimits();
const bands = [
  ['0 to 5 months', 0, 6],
  ['6 to 11 months', 6, 12],
  ['12 to 23 months', 12, 24],
  ['24 to 35 months', 24, 36],
  ['36 to 47 months', 36, 48],
  ['48 to 59 months', 48, 60],
];
const domainOf = (g) => {
  const sx = /Male/.test(g) ? 'boy' : /Female/.test(g) ? 'girl' : null;
  const band = /^Total$|^Male$|^Female$/.test(g)
    ? null
    : bands.find((b) => g.replace(/^(Male|Female) /, '') === b[0]);
  return (k) =>
    (!sx || k.scored.sex === sx) &&
    (!band || (k.scored.months !== null && k.scored.months >= band[1] && k.scored.months < band[2]));
};
let set2Total = 0;
let set2Ok = 0;
let set2Max = 0;
let dfSame = 0;
let dfTotal = 0;
for (const row of prevRows) {
  for (const ind of ['haz', 'waz', 'whz', 'bmiz']) {
    for (const cut of [-3, -2, -1, 1, 2, 3]) {
      const key = `${ind === 'bmiz' ? 'baz' : ind}${cut < 0 ? '_' : ''}${Math.abs(cut)}`;
      if (!(`${key}_r` in row)) continue;
      const inDom = domainOf(row.standard_strat);
      const obs = [];
      for (const k of kids) {
        if (k.weight === null) continue;
        const old = k.scored.months !== null && k.scored.months >= 60;
        if (old && /months/.test(row.standard_strat)) continue;
        let z = k.scored.z[ind];
        if (z !== null && beyond(z, ind, fixed)) z = null;
        let x = z === null ? null : cut < 0 ? (z < cut ? 1 : 0) : z > cut ? 1 : 0;
        if (ind !== 'haz' && k.scored.oedema) x = cut < 0 ? 1 : 0;
        if (old) x = null;
        const dom = inDom(k);
        if (dom && x === null) continue;
        obs.push({ x, weight: k.weight, cluster: null, stratum: null, inDomain: dom });
      }
      const e = estimate(obs);
      if (!e) continue;
      dfTotal++;
      if (String(e.df) === row[`${key}_df`]) dfSame++;
      const ours = {
        r: e.rate,
        se: e.se,
        ll: e.interval ? e.interval[0] : e.rate,
        ul: e.interval ? e.interval[1] : e.rate,
        unweighted_N: e.n,
      };
      for (const [stat, val] of Object.entries(ours)) {
        const exp = num(row[`${key}_${stat}`]);
        if (exp === null) continue;
        set2Total++;
        const d = Math.abs(exp - val);
        set2Max = Math.max(set2Max, d);
        if (d <= 1e-6 * Math.max(1, Math.abs(exp))) set2Ok++;
      }
    }
  }
}

// set3 & set4: mwana anthro.02 national survey and Nampula province
const a02 = parseCsv(resolve(CSV_DIR, 'anthro.02.csv'));
const evalA02 = (filterFn, weighted, withOedema) => {
  const kept = a02.filter((r) => num(r.flag_wfhz) !== 1 && num(r.wfhz) !== null);
  const runCut = (pred) =>
    estimate(
      kept.map((r) => {
        const z = num(r.wfhz);
        const o = withOedema && r.oedema === 'y';
        return {
          x: pred(z, o) ? 1 : 0,
          weight: weighted ? (num(r.wtfactor) ?? 1) : 1,
          cluster: r.cluster,
          stratum: null,
          inDomain: filterFn(r),
        };
      }),
    );
  return {
    gam: runCut((z, o) => z < -2 || o),
    sam: runCut((z, o) => z < -3 || o),
    mam: runCut((z, o) => z >= -3 && z < -2 && !o),
  };
};
const natW = evalA02(() => true, true, true);
const natU = evalA02(() => true, false, false);
const nampula = evalA02((r) => r.province === 'Nampula', true, true);
const r1 = (x) => Number((x * 100).toFixed(1));
const r2 = (x) => Number(x.toFixed(2));
const set3Equal =
  natW.gam.cases === 86 &&
  r1(natW.gam.rate) === 4.3 &&
  r1(natW.gam.linear[0]) === 3.2 &&
  r1(natW.gam.linear[1]) === 5.4 &&
  r2(natW.gam.deff) === 1.58 &&
  natW.sam.cases === 14 &&
  r1(natW.sam.rate) === 0.8 &&
  r1(natW.sam.linear[0]) === 0.2 &&
  r1(natW.sam.linear[1]) === 1.3 &&
  natW.mam.cases === 72 &&
  r1(natW.mam.rate) === 3.5 &&
  r1(natW.mam.linear[0]) === 2.6 &&
  r1(natW.mam.linear[1]) === 4.5 &&
  natU.gam.cases === 72 &&
  r1(natU.gam.rate) === 3.4 &&
  r1(natU.gam.linear[0]) === 2.6 &&
  r1(natU.gam.linear[1]) === 4.2;

// set5 & set6: WHO printed z-score tables
let whCells = 0;
let whEqual = 0;
let ageCells = 0;
let ageEqual = 0;
const kindMap = {
  wfh: ['height', true],
  wfl: ['length', true],
  lfa: ['haz', false],
  hfa: ['haz', false],
  wfa: ['waz', false],
  acf: ['muacz', false],
};
for (const f of readdirSync(TXT_DIR).filter((x) => x.endsWith('.txt'))) {
  const [kind, byLen] = kindMap[f.slice(0, 3)];
  const sex = /girls/.test(f) ? 'girl' : 'boy';
  for (const line of readFileSync(resolve(TXT_DIR, f), 'utf8').split('\n')) {
    let vals;
    if (byLen) {
      const parts = line.trim().split(/\s+/);
      if (parts.length !== 11 || !/^\d+\.\d$/.test(parts[0])) continue;
      vals = parts.map(Number);
    } else {
      const m = /^\s*\d+:\s*\d+\s+(.*)$/.exec(line);
      if (!m) continue;
      vals = m[1].trim().split(/\s+/).map(Number);
      if (kind === 'haz') vals.splice(4, 1);
    }
    if (vals.length !== 11 || vals.some(Number.isNaN)) continue;
    if (kind === 'haz' && f.startsWith('lfa') && vals[0] >= 24) continue;
    const lms = byLen ? lmsAtHeight(sex, vals[0], kind) : lmsAt(kind, sex, ageInDays(vals[0]));
    if (!lms) continue;
    [-3, -2, -1, 0, 1, 2, 3].forEach((k, idx) => {
      const y = k === 0 ? lms.m : sdValue(lms, k);
      const ok = Math.abs(y - vals[4 + idx]) <= 0.05 + 1e-9;
      if (byLen) {
        whCells++;
        if (ok) whEqual++;
      } else {
        ageCells++;
        if (ok) ageEqual++;
      }
    });
  }
}

const setsPath = resolve(ROOT, 'data/checks/sets.json');
const existing = existsSync(setsPath) ? JSON.parse(readFileSync(setsPath, 'utf8')) : { sets: {} };
existing.officialDate = new Date().toISOString().slice(0, 10);
existing.sets = {
  ...existing.sets,
  set1: {
    id: 'set1',
    compared: set1Total,
    equal: set1Equal,
    maxDiff: Number(set1Max.toFixed(6)),
    over60Excluded: over60,
    perIndex,
  },
  set2: {
    id: 'set2',
    compared: set2Total,
    equal: set2Ok,
    maxDiff: Number(set2Max.toExponential(2)),
    dfMatched: dfSame,
    dfTotal,
  },
  set3: {
    id: 'set3',
    allMatchedAtOneDecimal: set3Equal,
    gamCases: natW.gam.cases,
    samCases: natW.sam.cases,
    mamCases: natW.mam.cases,
  },
  set4: {
    id: 'set4',
    cases: nampula.gam.cases,
    rateMatched: r1(nampula.gam.rate) === 5.9 && r1(nampula.gam.linear[0]) === 4.1 && r1(nampula.gam.linear[1]) === 7.8,
    deffOurs: r2(nampula.gam.deff),
    deffPublished: 1.52,
  },
  set5: { id: 'set5', compared: whCells, equal: whEqual },
  set6: { id: 'set6', compared: ageCells, equal: ageEqual, differByPointOne: ageCells - ageEqual },
};
writeFileSync(setsPath, `${JSON.stringify(existing, null, 2)}\n`);
console.log('Updated data/checks/sets.json:', JSON.stringify(existing.sets, null, 2));
