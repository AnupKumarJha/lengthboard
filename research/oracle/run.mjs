// SPDX-License-Identifier: GPL-3.0-or-later
// Runs WHO's R `anthro`, `survey` and `nipnTK` via WebR on the deterministic inputs of `src/proof/invented.ts`
// and writes `data/checks/oracle-*.json` (plus updates set7-set9 in `data/checks/sets.json`).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { WebR } from 'webr';
import {
  hashChildren,
  hashSamples,
  hashSurveys,
  inventedChildren,
  inventedSamples,
  inventedSurveys,
} from '../../src/proof/invented.ts';
import { scoreChild } from '../../src/core/zscore.ts';
import { estimate } from '../../src/core/survey.ts';
import { lastDigits } from '../../src/core/digits.ts';
import { moments } from '../../src/core/stats.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const OUT = resolve(ROOT, 'data/checks');
mkdirSync(OUT, { recursive: true });

const webR = new WebR({ interactive: false });
await webR.init();
await webR.installPackages(['anthro', 'survey', 'nipnTK'], { quiet: true });

const enc = new TextEncoder();
const dec = new TextDecoder();
const runR = async (code) => {
  const shelter = await new webR.Shelter();
  const res = await shelter.captureR(code, { captureGraphics: false });
  const text = res.output.map((x) => (typeof x.data === 'string' ? x.data : '')).join('\n');
  await shelter.purge();
  return text;
};
const put = (path, text) => webR.FS.writeFile(path, enc.encode(text));
const get = async (path) => dec.decode(await webR.FS.readFile(path));
const parseCsv = (text) => {
  const [header, ...rows] = text
    .trim()
    .split('\n')
    .map((line) => line.split(',').map((cell) => cell.replace(/^"|"$/g, '').trim()));
  return rows.map((vals) => Object.fromEntries(header.map((k, i) => [k, vals[i]])));
};
const numOrNull = (s) => (s === undefined || s === '' || s === 'NA' || s === 'NaN' ? null : Number(s));

const versions = (
  await runR(
    'cat(R.version.string, "| anthro", as.character(packageVersion("anthro")), "| survey", as.character(packageVersion("survey")), "| nipnTK", as.character(packageVersion("nipnTK")))',
  )
).trim();
console.log(versions);

// 1. 2,000 invented children -> WHO `anthro`
const children = inventedChildren(2000, 202601);
const childrenHash = hashChildren(children);
const childCsv = [
  'row,sex,age,kg,cm,muac,pos,oedema',
  ...children.map((c) =>
    [
      c.row,
      c.sex === 'boy' ? 1 : 2,
      c.months ?? 'NA',
      c.kg ?? 'NA',
      c.cm ?? 'NA',
      c.muacMm === null ? 'NA' : (c.muacMm / 10).toFixed(1),
      c.position === 'lying' ? 'l' : c.position === 'standing' ? 'h' : 'NA',
      c.oedema ? 'y' : 'n',
    ].join(','),
  ),
].join('\n');
await put('/tmp/kids.csv', childCsv);
await runR(`
  library(anthro)
  d <- read.csv('/tmp/kids.csv', stringsAsFactors = FALSE)
  d$pos[d$pos == 'NA'] <- NA
  z <- anthro_zscores(
    sex = d$sex,
    age = d$age,
    is_age_in_month = TRUE,
    weight = d$kg,
    lenhei = d$cm,
    measure = d$pos,
    armc = d$muac,
    oedema = d$oedema
  )
  out <- data.frame(row = d$row, haz = z$zlen, waz = z$zwei, whz = z$zwfl, bmiz = z$zbmi, muacz = z$zac)
  write.csv(out, '/tmp/kids_out.csv', row.names = FALSE)
`);
const zRows = parseCsv(await get('/tmp/kids_out.csv')).map((r) => [
  numOrNull(r.haz),
  numOrNull(r.waz),
  numOrNull(r.whz),
  numOrNull(r.bmiz),
  numOrNull(r.muacz),
]);
writeFileSync(
  resolve(OUT, 'oracle-zscores.json'),
  `${JSON.stringify({ versions, hash: childrenHash, count: children.length, scores: zRows })}\n`,
);

// 2. 200 invented surveys x (all, boy, girl) -> R `survey`
const surveys = inventedSurveys(200, 202602);
const surveysHash = hashSurveys(surveys);
const surveyLines = ['s,h,c,w,sex,x'];
for (const s of surveys) {
  for (const r of s.rows) {
    surveyLines.push([s.id, r.stratum, r.cluster, r.weight, r.sex === 'boy' ? 1 : 2, r.x ?? 'NA'].join(','));
  }
}
await put('/tmp/surveys.csv', surveyLines.join('\n'));
await runR(`
  library(survey)
  options(survey.lonely.psu = 'adjust')
  d <- read.csv('/tmp/surveys.csv')
  out <- list()
  for (i in unique(d$s)) {
    e <- d[d$s == i, ]
    des <- svydesign(id = ~c, strata = ~h, weights = ~w, data = e, nest = TRUE)
    for (g in 0:2) {
      q <- if (g == 0) des else subset(des, sex == g)
      r <- tryCatch({
        m <- svymean(~x, q, na.rm = TRUE, deff = 'replace')
        ci <- attr(suppressWarnings(svyciprop(~x, q, method = 'logit', df = degf(des), na.rm = TRUE)), 'ci')
        li <- attr(suppressWarnings(svyciprop(~x, q, method = 'mean', df = degf(des), na.rm = TRUE)), 'ci')
        c(i, g, coef(m), SE(m), deff(m), ci, li, degf(des))
      }, error = function(z) c(i, g, rep(NA, 8)))
      out[[length(out) + 1]] <- r
    }
  }
  o <- as.data.frame(do.call(rbind, out))
  names(o) <- c('s', 'g', 'r', 'se', 'deff', 'll', 'ul', 'l1', 'l2', 'df')
  write.csv(format(o, digits = 15), '/tmp/surveys_out.csv', row.names = FALSE)
`);
const surveyRows = parseCsv(await get('/tmp/surveys_out.csv')).map((r) => [
  Number(r.s),
  Number(r.g),
  numOrNull(r.r),
  numOrNull(r.se),
  numOrNull(r.deff),
  numOrNull(r.ll),
  numOrNull(r.ul),
  numOrNull(r.l1),
  numOrNull(r.l2),
  numOrNull(r.df),
]);
writeFileSync(
  resolve(OUT, 'oracle-surveys.json'),
  `${JSON.stringify({ versions, hash: surveysHash, count: surveys.length, rows: surveyRows })}\n`,
);

// 3. 60 invented samples -> `nipnTK`
const samples = inventedSamples(60, 202603);
const samplesHash = hashSamples(samples);
const sampleLines = ['i,h,z'];
for (const s of samples) {
  for (let j = 0; j < s.heights.length; j++) {
    sampleLines.push(`${s.id},${s.heights[j]},${s.zValues[j]}`);
  }
}
await put('/tmp/samples.csv', sampleLines.join('\n'));
await runR(`
  library(nipnTK)
  d <- read.csv('/tmp/samples.csv')
  o <- do.call(rbind, lapply(unique(d$i), function(k) {
    e <- d[d$i == k, ]
    a <- digitPreference(e$h)
    b <- skewKurt(e$z)
    data.frame(i = k, dps = a$dps, s = b$s, k = b$k)
  }))
  write.csv(format(o, digits = 15), '/tmp/samples_out.csv', row.names = FALSE)
`);
const sampleRows = parseCsv(await get('/tmp/samples_out.csv')).map((r) => [
  Number(r.i),
  numOrNull(r.dps),
  numOrNull(r.s),
  numOrNull(r.k),
]);
writeFileSync(
  resolve(OUT, 'oracle-nipntk.json'),
  `${JSON.stringify({ versions, hash: samplesHash, count: samples.length, rows: sampleRows })}\n`,
);

// 4. Optional large 30,000-child check for set7 (only counts & max diff saved in sets.json)
const bigKids = inventedChildren(30000, 202699);
const bigCsv = [
  'row,sex,age,kg,cm,muac,pos,oedema',
  ...bigKids.map((c) =>
    [
      c.row,
      c.sex === 'boy' ? 1 : 2,
      c.months ?? 'NA',
      c.kg ?? 'NA',
      c.cm ?? 'NA',
      c.muacMm === null ? 'NA' : (c.muacMm / 10).toFixed(1),
      c.position === 'lying' ? 'l' : c.position === 'standing' ? 'h' : 'NA',
      c.oedema ? 'y' : 'n',
    ].join(','),
  ),
].join('\n');
await put('/tmp/big.csv', bigCsv);
await runR(`
  library(anthro)
  d <- read.csv('/tmp/big.csv', stringsAsFactors = FALSE)
  d$pos[d$pos == 'NA'] <- NA
  z <- anthro_zscores(sex=d$sex, age=d$age, is_age_in_month=TRUE, weight=d$kg, lenhei=d$cm, measure=d$pos, armc=d$muac, oedema=d$oedema)
  write.csv(data.frame(haz=z$zlen, waz=z$zwei, whz=z$zwfl, bmiz=z$zbmi, muacz=z$zac), '/tmp/big_out.csv', row.names=FALSE)
`);
const bigOut = parseCsv(await get('/tmp/big_out.csv'));
let bigTotal = 0;
let bigDiff = 0;
let bigMax = 0;
bigKids.forEach((c, i) => {
  const ours = scoreChild(c).z;
  const r = bigOut[i];
  for (const k of ['haz', 'waz', 'whz', 'bmiz', 'muacz']) {
    const rv = numOrNull(r[k]);
    const ov = ours[k];
    if (rv === null && ov === null) continue;
    bigTotal++;
    if (rv === null || ov === null) {
      bigDiff++;
    } else {
      const d = Math.abs(rv - ov);
      if (d > 1e-9) {
        bigDiff++;
        bigMax = Math.max(bigMax, d);
      }
    }
  }
});

// Compute set8 (surveys) and set9 (nipnTK) summaries against our own core
let s8Compared = 0;
let s8MaxRate = 0;
let s8MaxCi = 0;
for (const row of surveyRows) {
  const [sid, g, rr, rse, rdeff, rll, rul, rl1, rl2, rdf] = row;
  if (rr === null || rr === 0 || rr === 1 || rdf === null || rdf <= 1) continue;
  const s = surveys[sid];
  const e = estimate(s.rows.map((x) => ({ ...x, inDomain: g === 0 || (g === 1 ? x.sex === 'boy' : x.sex === 'girl') })));
  if (!e || !e.interval || !e.linear) continue;
  s8Compared++;
  s8MaxRate = Math.max(s8MaxRate, Math.abs(e.rate - rr), Math.abs(e.se - rse), Math.abs((e.deff ?? 0) - (rdeff ?? 0)));
  s8MaxCi = Math.max(
    s8MaxCi,
    Math.abs(e.interval[0] - rll),
    Math.abs(e.interval[1] - rul),
    Math.abs(e.linear[0] - rl1),
    Math.abs(e.linear[1] - rl2),
  );
}

let s9MaxDps = 0;
let s9MaxShape = 0;
for (const row of sampleRows) {
  const [sid, rdps, rs, rk] = row;
  const sample = samples[sid];
  const d = lastDigits(sample.heights, 'tenth');
  const m = moments(sample.zValues);
  if (d && rdps !== null) s9MaxDps = Math.max(s9MaxDps, Math.abs(Math.round(d.score * 100) / 100 - rdps));
  if (m && rs !== null && rk !== null) {
    s9MaxShape = Math.max(s9MaxShape, Math.abs(m.skew - rs), Math.abs(m.excessKurtosis - rk));
  }
}

const setsPath = resolve(OUT, 'sets.json');
const sets = existsSync(setsPath) ? JSON.parse(readFileSync(setsPath, 'utf8')) : { sets: {} };
sets.oracleDate = new Date().toISOString().slice(0, 10);
sets.oracleVersions = versions;
sets.sets.set7 = {
  id: 'set7',
  compared: bigTotal,
  equal: bigTotal - bigDiff,
  differ: bigDiff,
  maxDiff: Number(bigMax.toFixed(4)),
};
sets.sets.set8 = {
  id: 'set8',
  compared: s8Compared,
  maxRateSeDeffDiff: Number(s8MaxRate.toExponential(2)),
  maxIntervalDiff: Number(s8MaxCi.toExponential(2)),
};
sets.sets.set9 = {
  id: 'set9',
  compared: sampleRows.length,
  maxDpsDiff: Number(s9MaxDps.toFixed(6)),
  maxShapeDiff: Number(s9MaxShape.toExponential(2)),
};
writeFileSync(setsPath, `${JSON.stringify(sets, null, 2)}\n`);
console.log('Wrote oracle JSON files:', sets.sets.set7, sets.sets.set8, sets.sets.set9);
process.exit(0);
