// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Command-line interface for Lengthboard.
 * Exit codes: 0 done, 1 unreadable file, 2 stopped because columns/units are in doubt, 64 wrong usage.
 * Never returns a non-zero exit code for a survey's quality score.
 */
import { readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  analyse,
  BlockedError,
  blindSpot,
  childFrom,
  childrenInArea,
  childrenToCsv,
  clusterName,
  findRate,
  guessMapping,
  households,
  householdsFromPersons,
  lastDigits,
  MAX_INPUT_BYTES,
  type Mapping,
  openSheet,
  PlanError,
  type Rate,
  ReadError,
  readFile,
  remeasureSlip,
  type Survey,
  safeCsvCell,
  sampleForDeaths,
  sampleForRate,
  scoreChild,
  seedFrom,
  sha256Hex,
  type TableRule,
  tonight,
  type UnitReport,
  VERSION,
} from '../core/index.ts';

type Lang = 'en' | 'fr';

const HELP_EN = `Lengthboard ${VERSION} — Check a child nutrition survey while the children can still be measured again.

Usage:
  lengthboard check FILE       full analysis [--map FILE] [--table age|recorded|87|85] [--ages 6-59] [--csv OUT] [--json]
  lengthboard tonight FILE     which team or cluster to look at first [--by team|cluster] [--until YYYY-MM-DD]
  lengthboard slip FILE        tonight's blind re-measurement list [--day DATE | --clusters 7,8] [--key OUT.csv]
  lengthboard map FILE         print the guessed column mapping as JSON (edit and pass to --map)
  lengthboard zscore           one child --sex boy|girl --months M --cm H --kg W [--position lying|standing] [--muac MM] [--oedema]
  lengthboard samplesize       --rate R --margin M [--deff D] [--clusters C] [--household H --under5 U --nonresponse N] [--population N (children, or total people if --under5 is set)]
  lengthboard batch FOLDER     one summary CSV row per survey file in FOLDER

Options:
  --lang en|fr                 language for text output (default: en)
  --json                       print structured JSON
  --help, -h                   show this help
  --version, -v                print version

Exit codes: 0 done · 1 unreadable file · 2 stopped (columns/units in doubt) · 64 wrong usage.
Independent project. Not made, approved or endorsed by WHO, UNICEF, the SMART Initiative or the authors of ENA.`;

const HELP_FR = `Lengthboard ${VERSION} — Vérifiez une enquête nutritionnelle tant que les enfants peuvent encore être remesurés.

Utilisation :
  lengthboard check FICHIER    analyse complète [--map FICHIER] [--table age|recorded|87|85] [--ages 6-59] [--csv SORTIE] [--json]
  lengthboard tonight FICHIER  équipe ou grappe à regarder en premier [--by team|cluster] [--until AAAA-MM-JJ]
  lengthboard slip FICHIER     fiche de remesure à l'aveugle [--day DATE | --clusters 7,8] [--key SORTIE.csv]
  lengthboard map FICHIER      affiche la correspondance devinée des colonnes en JSON
  lengthboard zscore           un enfant --sex boy|girl --months M --cm H --kg W [--position lying|standing] [--muac MM] [--oedema]
  lengthboard samplesize       --rate R --margin M [--deff D] [--clusters C] [--household H --under5 U --nonresponse N] [--population N (enfants, ou population totale si --under5 est indiqué)]
  lengthboard batch DOSSIER    une ligne CSV par fichier d'enquête dans DOSSIER

Codes de sortie : 0 terminé · 1 fichier illisible · 2 bloqué (colonnes ou unités douteuses) · 64 erreur d'utilisation.
Projet indépendant, ni réalisé ni approuvé par l'OMS, l'UNICEF ou l'initiative SMART.`;

function parseArgs(argv: string[]): { positionals: string[]; flags: Record<string, string | boolean> } {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] as string;
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq > 0) {
        flags[a.slice(2, eq)] = a.slice(eq + 1);
      } else {
        const key = a.slice(2);
        const next = argv[i + 1];
        if (
          !['json', 'oedema', 'help', 'version'].includes(key) &&
          next !== undefined &&
          !next.startsWith('-')
        ) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (a === '-h') {
      flags.help = true;
    } else if (a === '-v') {
      flags.version = true;
    } else {
      positionals.push(a);
    }
  }
  return { positionals, flags };
}

const str = (flags: Record<string, string | boolean>, key: string): string | undefined => {
  const v = flags[key];
  return typeof v === 'string' ? v : undefined;
};

const num = (flags: Record<string, string | boolean>, key: string): number | undefined => {
  const s = str(flags, key);
  if (s === undefined && !(key in flags)) return undefined;
  if (!s?.trim() || !Number.isFinite(Number(s))) throw new UsageError(`Expected a number for --${key}.`);
  return Number(s);
};

function parseTable(raw: string | undefined): TableRule {
  if (!raw || raw === 'age') return 'age';
  if (raw === 'recorded') return 'recorded';
  if (raw === '87') return 87;
  if (raw === '85') return 85;
  throw new UsageError(`Unknown --table value "${raw}". Use age, recorded, 87 or 85.`);
}

function parseAges(raw: string | undefined): [number, number] {
  if (!raw) return [6, 60];
  const m = /^(\d+)-(\d+)$/.exec(raw);
  if (!m) throw new UsageError(`Invalid --ages "${raw}". Use e.g. 6-59 or 0-59.`);
  if (Number(m[1]) > Number(m[2]) || Number(m[2]) >= 60)
    throw new UsageError('Choose ages within 0–59 months.');
  return [Number(m[1]), Number(m[2]) + 1];
}

class UsageError extends Error {}

function inputBytes(filePath: string) {
  let bytes: Uint8Array;
  try {
    if (statSync(filePath).size > MAX_INPUT_BYTES) throw new ReadError('too-large');
    bytes = readFileSync(filePath);
  } catch (e) {
    if (e instanceof ReadError) throw e;
    throw new ReadError(e instanceof Error ? 'not-a-table' : 'empty');
  }
  return bytes;
}
function loadInput(filePath: string, mapPath?: string, ages?: [number, number]) {
  const bytes = inputBytes(filePath);
  const sheets = readFile(bytes, basename(filePath));
  const fingerprint = sha256Hex(bytes);
  const sheet = sheets[0];
  if (!sheet) throw new ReadError('empty');
  const mapping: Mapping = mapPath
    ? (JSON.parse(readFileSync(mapPath, 'utf8')) as Mapping)
    : guessMapping(sheet);
  const opened = openSheet(sheet, mapping, { ages });
  return { bytes, fingerprint, sheet, mapping, opened };
}

function fmtNum(x: number, dp: number, lang: Lang): string {
  const s = x.toFixed(dp);
  return lang === 'fr' ? s.replace('.', ',') : s;
}

function fmtRateCell(rate: Rate['estimate'], lang: Lang): string {
  if (!rate) return '—';
  const ofWord = lang === 'fr' ? 'sur' : 'of';
  const toWord = lang === 'fr' ? 'à' : 'to';
  const upTo = lang === 'fr' ? "jusqu'à" : 'up to';
  const cnt = `${String(rate.cases).padStart(3)} ${ofWord} ${rate.n}`;
  if (rate.n < 30) return cnt;
  if (rate.cases === 0 && rate.upperIfNone !== null) {
    return `${cnt}   ${upTo} ${fmtNum(rate.upperIfNone * 100, 1, lang)}%`;
  }
  const pct = `${fmtNum(rate.rate * 100, 1, lang)}%`.padStart(6);
  if (!rate.interval) return `${cnt}  ${pct}`;
  const lo = fmtNum(rate.interval[0] * 100, 1, lang);
  const hi = fmtNum(rate.interval[1] * 100, 1, lang);
  return `${cnt}  ${pct} (${lo} ${toWord} ${hi})`;
}

function tableLabel(table: TableRule, lang: Lang): string {
  if (table === 'age') return lang === 'fr' ? "selon l'âge" : 'by age';
  if (table === 'recorded') return lang === 'fr' ? 'selon la position' : 'by position';
  return `${table} cm`;
}

function referral(rows: number[], lang: Lang): string {
  const note =
    lang === 'fr'
      ? 'Vérifiez sans délai l’orientation selon le protocole local (PB < 115 mm à 6–59 mois ou œdèmes bilatéraux, vérifier les âges inconnus). Lignes'
      : 'Check referrals urgently under local protocols (MUAC < 115 mm at 6–59 months or bilateral oedema, verify unknown ages). Rows';
  return `${note} ${rows.join(', ')}`;
}

function formatCheckText(file: string, fingerprint: string, survey: Survey, lang: Lang): string {
  const lines: string[] = [];
  const clusters = new Set(survey.scored.map(clusterName).filter(Boolean)).size;
  const teams = new Set(survey.scored.map((c) => c.team).filter(Boolean)).size;
  const clusterStr =
    clusters > 0
      ? lang === 'fr'
        ? `${clusters} grappes`
        : `${clusters} clusters`
      : lang === 'fr'
        ? 'sans colonne grappe'
        : 'no cluster column';
  const teamStr =
    teams > 0
      ? lang === 'fr'
        ? `${teams} équipes`
        : `${teams} teams`
      : lang === 'fr'
        ? 'sans colonne équipe'
        : 'no team column';

  if (lang === 'fr') {
    lines.push(
      `${basename(file)}   ${survey.opened.rowsRead} lignes lues, ${survey.scored.length} enfants analysés, ${clusterStr}, ${teamStr}`,
    );
    lines.push(
      `empreinte ${fingerprint.slice(0, 16)}   lengthboard ${VERSION}   table poids-taille : ${tableLabel(survey.table, lang)}`,
    );
  } else {
    lines.push(
      `${basename(file)}   ${survey.opened.rowsRead} rows read, ${survey.scored.length} children analysed, ${clusterStr}, ${teamStr}`,
    );
    lines.push(
      `fingerprint ${fingerprint.slice(0, 16)}   lengthboard ${VERSION}   weight-for-height table: ${tableLabel(survey.table, lang)}`,
    );
  }

  const bs = blindSpot(survey.limits.survey);
  const fixedSam = findRate(survey.rates, 'wasting', 'severe', 'fixed');
  if (bs.severeImpossible || survey.urgentRows.length > 0) {
    lines.push('');
    lines.push(lang === 'fr' ? 'LIRE AVEC PRUDENCE' : 'READ WITH CARE');
    if (
      bs.severeImpossible &&
      survey.limits.survey.low.whz !== undefined &&
      survey.limits.survey.high.whz !== undefined
    ) {
      const lo = fmtNum(survey.limits.survey.low.whz, 2, lang);
      const hi = fmtNum(survey.limits.survey.high.whz, 2, lang);
      if (lang === 'fr') {
        lines.push(
          `  Les limites autour de la moyenne vont de ${lo} à ${hi}, ce qui exclut tous les scores inférieurs à −3. Les œdèmes restent comptés.`,
        );
        if (fixedSam && fixedSam.n < 30) lines.push(`  Limites fixes : ${fmtRateCell(fixedSam, lang)}`);
        else if (fixedSam) {
          lines.push(
            `  Avec les limites fixes il y a ${fixedSam.cases} enfants sévèrement émaciés (${fmtNum(fixedSam.rate * 100, 1, lang)} %).`,
          );
        }
      } else {
        lines.push(
          `  Limits around this survey's average run from ${lo} to ${hi}, excluding all scores below −3. Oedema still counts.`,
        );
        if (fixedSam && fixedSam.n < 30) lines.push(`  Fixed limits: ${fmtRateCell(fixedSam, lang)}`);
        else if (fixedSam) {
          lines.push(
            `  With the fixed limits there are ${fixedSam.cases} severely wasted children (${fmtNum(fixedSam.rate * 100, 1, lang)}%).`,
          );
        }
      }
    }
    if (survey.urgentRows.length) lines.push(referral(survey.urgentRows, lang));
  }

  lines.push('');
  const hLeft = lang === 'fr' ? 'TAUX' : 'RATES';
  const hSurvey = lang === 'fr' ? 'limites autour de la moyenne' : 'limits around the average';
  const hFixed = lang === 'fr' ? 'limites fixes' : 'fixed limits';
  lines.push(`${hLeft.padEnd(26)}${hSurvey.padEnd(36)}${hFixed}`);

  const rowDefs: [string, 'wasting' | 'wastingArm' | 'stunting' | 'underweight', 'all' | 'severe'][] = [
    [lang === 'fr' ? '  émaciés' : '  wasted', 'wasting', 'all'],
    [lang === 'fr' ? '    sévèrement' : '    severely', 'wasting', 'severe'],
    [lang === 'fr' ? '  bras < 125 mm' : '  arm under 125 mm', 'wastingArm', 'all'],
    [lang === 'fr' ? '    < 115 mm' : '    under 115 mm', 'wastingArm', 'severe'],
    [lang === 'fr' ? '  retard de croissance' : '  stunted', 'stunting', 'all'],
    [lang === 'fr' ? '    sévère' : '    severely', 'stunting', 'severe'],
    [lang === 'fr' ? '  insuffisance pondérale' : '  underweight', 'underweight', 'all'],
  ];
  for (const [label, key, sev] of rowDefs) {
    if (key === 'wastingArm') {
      const est = findRate(survey.rates, key, sev, 'none');
      lines.push(
        `${label.padEnd(26)}${fmtRateCell(est, lang).padEnd(36)}${lang === 'fr' ? 'identique' : 'same'}`,
      );
    } else {
      const sEst = findRate(survey.rates, key, sev, 'survey');
      const fEst = findRate(survey.rates, key, sev, 'fixed');
      const mid = fmtRateCell(sEst, lang);
      const midCol = mid.length >= 34 ? `${mid}  ` : mid.padEnd(36);
      lines.push(`${label.padEnd(26)}${midCol}${fmtRateCell(fEst, lang)}`);
    }
  }

  const df = survey.rates.find((r) => r.estimate)?.estimate?.df;
  if (df !== undefined && df < 10)
    lines.push(
      df < 1
        ? lang === 'fr'
          ? 'Pas d’intervalle, degrés de liberté insuffisants.'
          : 'No interval, insufficient degrees of freedom.'
        : lang === 'fr'
          ? 'Peu de grappes, intervalles approximatifs.'
          : 'Few clusters, treat intervals as rough.',
    );
  lines.push(
    lang === 'fr'
      ? 'Si aucun cas, la borne suppose des tirages indépendants. PB de 6 à 59 mois, selon le protocole local. Aucun diagnostic individuel.'
      : 'Zero-case bounds assume independent draws. MUAC at 6–59 months, check local protocols. No individual diagnosis.',
  );
  // Sensitivity line across table rules
  const grouped = new Map<TableRule, { survey?: number | null; fixed?: number | null }>();
  for (const s of survey.sensitivity) {
    const cur = grouped.get(s.table) ?? {};
    cur[s.rule] = s.wasting;
    grouped.set(s.table, cur);
  }
  const sensParts = [...grouped.entries()].map(([t, v]) => {
    const name =
      t === 'age'
        ? lang === 'fr'
          ? 'âge'
          : 'age'
        : t === 'recorded'
          ? lang === 'fr'
            ? 'position'
            : 'position'
          : `${t} cm`;
    const a = v.survey !== null && v.survey !== undefined ? fmtNum(v.survey * 100, 1, lang) : '—';
    const b = v.fixed !== null && v.fixed !== undefined ? fmtNum(v.fixed * 100, 1, lang) : '—';
    return `${name} ${a} / ${b}`;
  });
  lines.push(
    lang === 'fr'
      ? `  Intervalles à 95 % selon le plan indiqué. Émaciation selon la table : ${sensParts.join(', ')}`
      : `  95% ranges use the mapped design. Wasting by table rule: ${sensParts.join(', ')}`,
  );

  // Ten checks
  lines.push('');
  lines.push(
    lang === 'fr'
      ? `${'DIX CONTRÔLES'.padEnd(40)}${'valeur'.padEnd(11)}points`
      : `${'TEN CHECKS'.padEnd(40)}${'value'.padEnd(11)}points`,
  );
  const byKey = new Map(survey.checks.results.map((r) => [r.key, r]));
  const cFlag = byKey.get('flagged');
  const cSex = byKey.get('sexRatio');
  const cAge = byKey.get('ageRatio');
  const cDw = byKey.get('digitsWeight');
  const cDh = byKey.get('digitsHeight');
  const cDm = byKey.get('digitsMuac');
  const cSd = byKey.get('spread');
  const cSk = byKey.get('skew');
  const cKu = byKey.get('kurtosis');
  const cCl = byKey.get('clumping');

  const hDigits = lastDigits(
    survey.scored.map((c) => c.cm),
    'tenth',
  );
  const hPct05 = hDigits ? Math.round((100 * hDigits.endIn0or5) / hDigits.n) : null;

  const chkLine = (label: string, val: string, pts: number | null, extra = '') => {
    const pStr = pts === null ? '—' : String(pts);
    lines.push(`  ${label.padEnd(38)}${val.padEnd(12)}${pStr.padStart(5)}${extra ? `   ${extra}` : ''}`);
  };
  chkLine(
    lang === 'fr' ? 'hors limites' : 'beyond the limits',
    cFlag?.value != null ? `${fmtNum(cFlag.value, 1, lang)}%` : '—',
    cFlag?.points ?? null,
  );
  chkLine(
    lang === 'fr' ? 'garçons / filles' : 'boys to girls',
    cSex?.counts ? `${cSex.counts[0]} : ${cSex.counts[1]}` : '—',
    cSex?.points ?? null,
  );
  chkLine(
    lang === 'fr' ? 'jeunes / plus âgés' : 'younger to older',
    cAge?.counts ? `${cAge.counts[0]} : ${cAge.counts[1]}` : '—',
    cAge?.points ?? null,
  );
  chkLine(
    lang === 'fr' ? 'dernier chiffre du poids' : 'last digit of weight',
    cDw?.value != null ? `score ${Math.round(cDw.value)}` : '—',
    cDw?.points ?? null,
  );
  chkLine(
    lang === 'fr' ? 'dernier chiffre de la taille' : 'last digit of height',
    cDh?.value != null ? `score ${Math.round(cDh.value)}` : '—',
    cDh?.points ?? null,
    hPct05 !== null ? (lang === 'fr' ? `${hPct05} % finissent par 0 ou 5` : `${hPct05}% end in 0 or 5`) : '',
  );
  chkLine(
    lang === 'fr' ? 'dernier chiffre du bras' : 'last digit of arm circumference',
    cDm?.value != null ? `score ${Math.round(cDm.value)}` : '—',
    cDm?.points ?? null,
  );
  chkLine(
    lang === 'fr' ? 'dispersion (écart-type)' : 'spread',
    cSd?.value != null ? fmtNum(cSd.value, 2, lang) : '—',
    cSd?.points ?? null,
  );
  const shapePts =
    cSk?.points !== null && cSk?.points !== undefined && cKu?.points !== null && cKu?.points !== undefined
      ? cSk.points + cKu.points
      : null;
  const shapeLabel =
    cSk?.value != null && cKu?.value != null
      ? lang === 'fr'
        ? `asymétrie ${fmtNum(cSk.value, 2, lang)}, aplatissement ${fmtNum(cKu.value, 2, lang)}`
        : `skewness ${fmtNum(cSk.value, 2, lang)}, kurtosis ${fmtNum(cKu.value, 2, lang)}`
      : lang === 'fr'
        ? 'asymétrie, aplatissement'
        : 'skewness, kurtosis';
  chkLine(shapeLabel, '', shapePts);
  chkLine(
    lang === 'fr' ? 'cas par grappe' : 'cases per cluster',
    cCl?.p != null ? `p ${fmtNum(cCl.p, 2, lang)}` : '—',
    cCl?.points ?? null,
  );

  if (survey.checks.total !== null) {
    const bandDesc =
      survey.checks.band === 'excellent'
        ? '0 to 9'
        : survey.checks.band === 'good'
          ? '10 to 14'
          : survey.checks.band === 'acceptable'
            ? '15 to 24'
            : '25 or more';
    lines.push(
      lang === 'fr'
        ? `  total ${survey.checks.total} points (${survey.checks.ran} contrôles sur 10). Le score lui-même est contesté : voir les sept vues sans points.`
        : `  total ${survey.checks.total} points ("${survey.checks.band}" is ${bandDesc}). The scoring itself is disputed: see the seven views without points.`,
    );
  } else {
    lines.push(
      lang === 'fr'
        ? '  moins de 100 enfants : pas de total ni de classe.'
        : '  fewer than 100 children: no total and no class.',
    );
  }

  // Tonight section
  const useTeams = survey.teams.length > 0;
  const units = useTeams ? survey.teams : survey.clusters;
  const kindLabel = useTeams ? (lang === 'fr' ? 'équipes' : 'teams') : lang === 'fr' ? 'grappes' : 'clusters';
  lines.push('');
  lines.push(lang === 'fr' ? `À REGARDER EN PREMIER (${kindLabel})` : `LOOK HERE FIRST (${kindLabel})`);
  lines.push(...formatTonightLines(units, survey, useTeams ? 'team' : 'cluster', lang));

  return `${lines.join('\n')}\n`;
}

function formatTonightLines(
  units: UnitReport[],
  survey: Survey,
  by: 'team' | 'cluster',
  lang: Lang,
): string[] {
  const out: string[] = [];
  let maybeCount = 0;
  const prefix = by === 'team' ? (lang === 'fr' ? 'équipe' : 'team') : lang === 'fr' ? 'grappe' : 'cluster';

  for (const u of units) {
    for (const f of u.findings) {
      if (f.level === 'maybe') maybeCount++;
      if (f.level !== 'first') continue;
      const own = survey.scored.filter((c) => (by === 'cluster' ? clusterName(c) : c.team) === u.unit);
      let desc = '';
      if (f.test === 'digitsHeight') {
        const d = lastDigits(
          own.map((c) => c.cm),
          'tenth',
        );
        desc = d
          ? lang === 'fr'
            ? `tailles : ${d.endIn0or5} sur ${d.n} finissent par 0 ou 5`
            : `heights: ${d.endIn0or5} of ${d.n} end in 0 or 5`
          : `heights: score ${fmtNum(f.value, 1, lang)}`;
      } else if (f.test === 'digitsWeight') {
        desc =
          lang === 'fr'
            ? `poids : score des chiffres ${fmtNum(f.value, 1, lang)}`
            : `weights: digit score ${fmtNum(f.value, 1, lang)}`;
      } else if (f.test === 'digitsMuac') {
        desc =
          lang === 'fr'
            ? `bras : score des chiffres ${fmtNum(f.value, 1, lang)}`
            : `arm circumference: digit score ${fmtNum(f.value, 1, lang)}`;
      } else if (f.test === 'wide') {
        desc =
          lang === 'fr'
            ? `poids pour la taille très dispersé (écart-type ${fmtNum(f.value, 2, lang)}, ${f.n} enfants)`
            : `weight-for-height is spread much wider than children usually are (SD ${fmtNum(f.value, 2, lang)}, ${f.n} children)`;
      } else if (f.test === 'alike') {
        desc =
          lang === 'fr'
            ? `mesures plus semblables que d'habitude (écart-type ${fmtNum(f.value, 2, lang)}, ${f.n} enfants)`
            : `children are more alike than children usually are (SD ${fmtNum(f.value, 2, lang)}, ${f.n} children)`;
      } else {
        desc =
          lang === 'fr'
            ? `${Math.round(f.value)} enfants sur ${f.n} hors limites`
            : `${Math.round(f.value)} of ${f.n} children beyond the limits`;
      }
      out.push(`  ${`${prefix} ${u.unit}`.padEnd(12)}${desc}`);
    }
  }
  if (out.length === 0) {
    out.push(lang === 'fr' ? '  Rien ne ressort pour le moment.' : '  Nothing stands out right now.');
  }
  if (maybeCount > 0) {
    out.push(
      lang === 'fr'
        ? `  ${maybeCount} autres signaux peuvent relever du hasard.`
        : `  ${maybeCount} more marks could be chance.`,
    );
  }
  return out;
}

export function runCli(argv: string[]): { code: number; stdout: string; stderr: string } {
  const { positionals, flags } = parseArgs(argv);
  const lang: Lang = str(flags, 'lang') === 'fr' ? 'fr' : 'en';
  const asJson = Boolean(flags.json);

  if (flags.version) return { code: 0, stdout: `${VERSION}\n`, stderr: '' };
  const cmd = positionals[0];
  if (!cmd || flags.help) return { code: 0, stdout: `${lang === 'fr' ? HELP_FR : HELP_EN}\n`, stderr: '' };

  try {
    const options: Record<string, string> = {
      map: '',
      check: 'map table ages csv',
      tonight: 'map by until',
      slip: 'map day clusters key',
      zscore: 'sex months cm kg muac position table oedema',
      samplesize: 'rate margin deff clusters household under5 nonresponse population deaths days',
      batch: 'table',
    };
    const allowed = new Set(['json', 'lang', ...(options[cmd] ?? '').split(' ')]);
    for (const [key, v] of Object.entries(flags)) {
      if (!allowed.has(key)) throw new UsageError(`Unknown option --${key} for ${cmd}.`);
      if (key === 'json' || key === 'oedema') {
        if (v !== true) throw new UsageError(`--${key} takes no value.`);
      } else if (typeof v !== 'string' || !v.trim()) throw new UsageError(`Missing value for --${key}.`);
      if (
        (key === 'day' || key === 'until') &&
        typeof v === 'string' &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(v) ||
          !Number.isFinite(Date.parse(v)) ||
          new Date(v).toISOString().slice(0, 10) !== v)
      )
        throw new UsageError(`Invalid --${key}. Use YYYY-MM-DD.`);
    }
    if (flags.day && flags.clusters) throw new UsageError('Choose either --day or --clusters.');
    switch (cmd) {
      case 'map': {
        const file = positionals[1];
        if (!file) throw new UsageError('map requires a FILE argument.');
        const bytes = inputBytes(file);
        const sheet = readFile(bytes, basename(file))[0];
        if (!sheet) throw new ReadError('empty');
        return { code: 0, stdout: `${JSON.stringify(guessMapping(sheet), null, 2)}\n`, stderr: '' };
      }

      case 'check': {
        const file = positionals[1];
        if (!file) throw new UsageError('check requires a FILE argument.');
        const table = parseTable(str(flags, 'table'));
        const ages = parseAges(str(flags, 'ages'));
        const { fingerprint, opened } = loadInput(file, str(flags, 'map'), ages);
        const survey = analyse(opened, { table });
        const csvOut = str(flags, 'csv');
        if (csvOut) writeFileSync(csvOut, childrenToCsv(survey, lang), 'utf8');
        if (asJson)
          return { code: 0, stdout: `${JSON.stringify({ fingerprint, survey }, null, 2)}\n`, stderr: '' };
        return { code: 0, stdout: formatCheckText(file, fingerprint, survey, lang), stderr: '' };
      }

      case 'tonight': {
        const file = positionals[1];
        if (!file) throw new UsageError('tonight requires a FILE argument.');
        const until = str(flags, 'until');
        const byFlag = str(flags, 'by');
        if (byFlag && byFlag !== 'team' && byFlag !== 'cluster') {
          throw new UsageError('--by must be team or cluster.');
        }
        const { opened } = loadInput(file, str(flags, 'map'));
        const survey = analyse(opened, { until });
        const by: 'team' | 'cluster' =
          byFlag === 'team' || byFlag === 'cluster' ? byFlag : survey.teams.length > 0 ? 'team' : 'cluster';
        const scope = until
          ? survey.scored.filter((c) => c.measured !== null && c.measured <= until)
          : survey.scored;
        const units = tonight(scope, by);
        const urgent = new Set(survey.urgentRows);
        const rows = scope.filter((c) => urgent.has(c.row)).map((c) => c.row);
        const warning = rows.length ? `${referral(rows, lang)}\n` : '';
        if (asJson) return { code: 0, stdout: `${JSON.stringify(units, null, 2)}\n`, stderr: warning };
        const header = until ? `${basename(file)} (${until})\n` : `${basename(file)}\n`;
        return {
          code: 0,
          stdout: `${header}${warning}${formatTonightLines(units, { ...survey, scored: scope }, by, lang).join('\n')}\n`,
          stderr: '',
        };
      }

      case 'slip': {
        const file = positionals[1];
        if (!file) throw new UsageError('slip requires a FILE argument.');
        const day = str(flags, 'day');
        const clusterFilter = str(flags, 'clusters')
          ?.split(',')
          .map((x) => x.trim())
          .filter(Boolean);
        const { fingerprint, opened } = loadInput(file, str(flags, 'map'));
        const survey = analyse(opened);
        let scopeRows: number[];
        if (clusterFilter && clusterFilter.length > 0) {
          const set = new Set(clusterFilter);
          scopeRows = survey.scored.filter((c) => set.has(clusterName(c) ?? '')).map((c) => c.row);
        } else if (day) {
          scopeRows = survey.scored.filter((c) => c.measured === day).map((c) => c.row);
        } else {
          const flaggedUnits = (survey.teams.length > 0 ? survey.teams : survey.clusters).filter((u) =>
            u.findings.some((f) => f.level === 'first'),
          );
          if (flaggedUnits.length > 0) {
            const by = survey.teams.length > 0 ? 'team' : 'cluster';
            const names = new Set(flaggedUnits.map((u) => u.unit));
            scopeRows = survey.scored
              .filter((c) => names.has((by === 'cluster' ? clusterName(c) : c.team) ?? ''))
              .map((c) => c.row);
          } else {
            scopeRows = survey.scored.map((c) => c.row);
          }
        }
        const dayNum = day ? Number(day.replace(/-/g, '')) : 0;
        const seed = seedFrom(fingerprint) ^ dayNum;
        const result = remeasureSlip(
          day ? survey.scored.filter((c) => c.measured !== null && c.measured <= day) : survey.scored,
          scopeRows,
          seed,
        );
        const keyOut = str(flags, 'key');
        if (keyOut) {
          const keyLines = [
            'row,reason,suspect,indices',
            ...result.key.map((k) => `${k.row},${k.reason},${k.suspect ?? ''},${k.index.join('+')}`),
          ];
          writeFileSync(keyOut, `${keyLines.join('\n')}\n`, 'utf8');
        }
        if (asJson)
          return { code: 0, stdout: `${JSON.stringify({ seed, ...result }, null, 2)}\n`, stderr: '' };
        const lines = [
          lang === 'fr'
            ? 'Mesurez à nouveau ces enfants. Écrivez ce que vous lisez.'
            : 'Measure these children again. Write what you read.',
          'line,cluster,team,label,row,sex,months',
          ...result.slip.map((r, i) =>
            [i + 1, r.cluster ?? '', r.team ?? '', r.label ?? '', r.row, r.sex ?? '', r.months ?? '']
              .map((v) => safeCsvCell(String(v), ','))
              .join(','),
          ),
        ];
        return { code: 0, stdout: `${lines.join('\n')}\n`, stderr: '' };
      }

      case 'zscore': {
        const sexRaw = str(flags, 'sex');
        const sex =
          sexRaw === 'boy' || sexRaw === 'm' || sexRaw === '1'
            ? 'boy'
            : sexRaw === 'girl' || sexRaw === 'f' || sexRaw === '2'
              ? 'girl'
              : null;
        if (!sex) throw new UsageError('zscore requires --sex boy|girl.');
        const months = num(flags, 'months');
        const cm = num(flags, 'cm');
        const kg = num(flags, 'kg');
        const muac = num(flags, 'muac');
        const posRaw = str(flags, 'position');
        if (posRaw && posRaw !== 'lying' && posRaw !== 'standing')
          throw new UsageError('Use --position lying or standing.');
        if (months !== undefined && (months < 0 || months >= 60))
          throw new UsageError('Choose an age below 60 months.');
        const position = posRaw === 'lying' || posRaw === 'standing' ? posRaw : null;
        const table = parseTable(str(flags, 'table'));
        const scored = scoreChild(
          childFrom({
            sex,
            months: months ?? null,
            cm: cm ?? null,
            kg: kg ?? null,
            muacMm: muac ?? null,
            position,
            oedema: Boolean(flags.oedema),
          }),
          { table },
        );
        if (asJson) return { code: 0, stdout: `${JSON.stringify(scored, null, 2)}\n`, stderr: '' };
        const out = [
          `cm_used: ${scored.cmUsed ?? '—'}`,
          `haz:     ${scored.z.haz ?? '—'}`,
          `waz:     ${scored.z.waz ?? '—'}`,
          `whz:     ${scored.z.whz ?? '—'}`,
          `bmiz:    ${scored.z.bmiz ?? '—'}`,
          `muacz:   ${scored.z.muacz ?? '—'}`,
        ];
        return { code: 0, stdout: `${out.join('\n')}\n`, stderr: '' };
      }

      case 'samplesize': {
        const deaths = num(flags, 'deaths');
        const rate = num(flags, 'rate');
        const margin = num(flags, 'margin');
        const deff = num(flags, 'deff');
        const clusters = num(flags, 'clusters');
        const hhSize = num(flags, 'household');
        const under5 = num(flags, 'under5');
        const nonResponse = num(flags, 'nonresponse') ?? 0;
        if (flags.nonresponse !== undefined && hhSize === undefined)
          throw new UsageError('--nonresponse needs --household.');
        if (deaths === undefined && hhSize !== undefined && under5 === undefined)
          throw new UsageError('--household needs --under5.');
        if (deaths !== undefined) {
          if (rate !== undefined || flags.population !== undefined || under5 !== undefined)
            throw new UsageError('Choose one planning mode.');
          const days = num(flags, 'days');
          if (margin === undefined || days === undefined) {
            throw new UsageError('samplesize --deaths requires --margin and --days.');
          }
          const persons = sampleForDeaths({ ratePer10000PerDay: deaths, margin, days, deff, clusters });
          const hh =
            hhSize !== undefined
              ? householdsFromPersons({ persons, householdSize: hhSize, nonResponse })
              : null;
          if (asJson)
            return {
              code: 0,
              stdout: `${JSON.stringify({ persons, households: hh }, null, 2)}\n`,
              stderr: '',
            };
          return {
            code: 0,
            stdout: `persons: ${persons}${hh !== null ? `\nhouseholds: ${hh}` : ''}\n`,
            stderr: '',
          };
        }
        if (flags.days !== undefined) throw new UsageError('--days needs --deaths.');
        if (rate === undefined || margin === undefined) {
          throw new UsageError('samplesize requires --rate and --margin (or --deaths, --margin and --days).');
        }
        const popPeople = num(flags, 'population');
        const population =
          popPeople !== undefined && under5 !== undefined ? childrenInArea(popPeople, under5) : popPeople;
        const children = sampleForRate({ rate, margin, deff, clusters, population });
        const hh =
          hhSize !== undefined && under5 !== undefined
            ? households({ children, householdSize: hhSize, shareUnderFive: under5, nonResponse })
            : null;
        if (asJson)
          return {
            code: 0,
            stdout: `${JSON.stringify({ children, households: hh }, null, 2)}\n`,
            stderr: '',
          };
        return {
          code: 0,
          stdout: `children: ${children}${hh !== null ? `\nhouseholds: ${hh}` : ''}\n`,
          stderr: '',
        };
      }

      case 'batch': {
        const folder = positionals[1];
        if (!folder) throw new UsageError('batch requires a FOLDER argument.');
        const table = parseTable(str(flags, 'table'));
        const entries = readdirSync(folder)
          .filter((f) => /\.(csv|tsv|xlsx|xlsm)$/i.test(f))
          .sort();
        const out = ['file,status,children,wasting_survey_pct,wasting_fixed_pct,points,band,guards'];
        for (const entry of entries) {
          const full = join(folder, entry);
          const filename = safeCsvCell(entry, ',');
          if (!statSync(full).isFile()) continue;
          try {
            const { opened } = loadInput(full);
            if (opened.blocked) {
              const ids = opened.guards
                .filter((g) => g.level === 'stop')
                .map((g) => g.id)
                .join('+');
              out.push(`${filename},blocked,${opened.children.length},,,,,${ids}`);
              continue;
            }
            const s = analyse(opened, { table });
            const ws = findRate(s.rates, 'wasting', 'all', 'survey');
            const wf = findRate(s.rates, 'wasting', 'all', 'fixed');
            out.push(
              [
                filename,
                'ok',
                s.scored.length,
                ws && ws.n >= 30 ? (ws.rate * 100).toFixed(1) : '',
                wf && wf.n >= 30 ? (wf.rate * 100).toFixed(1) : '',
                s.checks.total ?? '',
                s.checks.band ?? '',
                '',
              ].join(','),
            );
          } catch (e) {
            out.push(`${filename},error,,,,,,${e instanceof Error ? e.message.replace(/,/g, ';') : 'error'}`);
          }
        }
        return { code: 0, stdout: `${out.join('\n')}\n`, stderr: '' };
      }

      default:
        throw new UsageError(`Unknown command "${cmd}". Run "lengthboard --help".`);
    }
  } catch (err) {
    if (err instanceof UsageError || err instanceof PlanError) {
      return { code: 64, stdout: '', stderr: `${err.message}\n` };
    }
    if (err instanceof BlockedError) {
      return {
        code: 2,
        stdout: '',
        stderr:
          lang === 'fr'
            ? `Bloqué : les colonnes ou unités sont douteuses (${err.guardIds.join(', ')}).\n`
            : `Stopped: columns or units are in doubt (${err.guardIds.join(', ')}).\n`,
      };
    }
    if (err instanceof ReadError) {
      return { code: 1, stdout: '', stderr: `${err.message}\n` };
    }
    return { code: 1, stdout: '', stderr: `${err instanceof Error ? err.message : String(err)}\n` };
  }
}

const isEntry = process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) {
  const res = runCli(process.argv.slice(2));
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  process.exitCode = res.code;
}
