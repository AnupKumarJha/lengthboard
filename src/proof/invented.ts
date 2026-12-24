// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Deterministic invented children, surveys and samples shared by `research/oracle/` and `src/proof/checks.ts`.
 * Both sides compute the same SHA-256 over the generated inputs before comparing answers.
 */
import { mulberry32, normalFrom } from '../core/random.ts';
import { sha256Hex } from '../core/sha256.ts';
import type { Obs } from '../core/survey.ts';
import type { Child, Position, Sex } from '../core/types.ts';
import { childFrom } from '../core/zscore.ts';

const encoder = new TextEncoder();

export interface InventedSurvey {
  id: number;
  rows: (Obs & { sex: Sex })[];
}

export interface InventedSample {
  id: number;
  heights: number[];
  zValues: number[];
}

/**
 * Generates `count` deterministic children for checking all five z-scores against WHO's R `anthro` package.
 * Avoids the binary-floating-point lying-correction boundary where `(cm - 0.7) * 10` falls just below an integer.
 */
export function inventedChildren(count = 2000, seed = 202601): Child[] {
  const u = mulberry32(seed);
  const out: Child[] = [];
  for (let i = 0; i < count; i++) {
    const sex: Sex = u() < 0.5 ? 'boy' : 'girl';
    const months =
      i < 40
        ? ([0, 0.5, 6, 8.9, 9.0, 23.9, 24.0, 24.05, 59.99, 60.0, 61.2][i % 11] ?? 12)
        : Math.round(u() * 61.5 * 100) / 100;
    const ageDays = Math.floor(months * 30.4375 + 0.5);
    const posRoll = u();
    const position: Position | null = posRoll < 0.4 ? 'lying' : posRoll < 0.8 ? 'standing' : null;
    const oedema = u() < 0.03;

    // Draw a realistic height for age, redrawing if lying >= 731 days hits the binary floor boundary.
    let cm: number | null = null;
    if (u() >= 0.03) {
      for (;;) {
        const base = 47 + Math.min(60, months) * 1.05 + (u() - 0.5) * 18;
        const candidate = Math.round(Math.max(44, Math.min(121, base)) * 10) / 10;
        if (position === 'lying' && ageDays >= 731) {
          const adj = candidate - 0.7;
          if (Math.floor(adj * 10) !== Math.round(adj * 10)) continue;
        }
        cm = candidate;
        break;
      }
    }

    const kg =
      u() < 0.03 ? null : Math.round(Math.max(1.8, (cm ? (cm - 35) * 0.22 : 10) + (u() - 0.5) * 7) * 10) / 10;
    const muacMm = u() < 0.08 ? null : Math.round(95 + u() * 110);

    out.push(
      childFrom({
        row: i + 1,
        sex,
        months,
        ageDays,
        kg,
        cm,
        muacMm,
        position,
        oedema,
      }),
    );
  }
  return out;
}

export function hashChildren(children: readonly Child[]): string {
  const lines = children.map((c) =>
    [
      c.row,
      c.sex === 'boy' ? 1 : 2,
      c.ageDays ?? '',
      c.months ?? '',
      c.kg ?? '',
      c.cm ?? '',
      c.muacMm ?? '',
      c.position ?? '',
      c.oedema ? 1 : 0,
    ].join(','),
  );
  return sha256Hex(encoder.encode(lines.join('\n')));
}

/** Generates `count` deterministic stratified cluster surveys with unequal weights and missingness. */
export function inventedSurveys(count = 200, seed = 202602): InventedSurvey[] {
  const u = mulberry32(seed);
  const out: InventedSurvey[] = [];
  for (let s = 0; s < count; s++) {
    const strataCount = 1 + Math.floor(u() * 3);
    const clustersPerStratum = 2 + Math.floor(u() * 14);
    const rows: (Obs & { sex: Sex })[] = [];
    let clusterId = 0;
    for (let h = 1; h <= strataCount; h++) {
      for (let j = 0; j < clustersPerStratum; j++) {
        clusterId++;
        const base = 0.03 + u() * 0.25;
        const size = 4 + Math.floor(u() * 25);
        for (let i = 0; i < size; i++) {
          const weight = Math.round((0.2 + 3 * u()) * 1000) / 1000;
          const sex: Sex = u() < 0.5 ? 'boy' : 'girl';
          const x = u() < 0.05 ? null : u() < base ? 1 : 0;
          rows.push({
            x,
            weight,
            cluster: String(clusterId),
            stratum: String(h),
            inDomain: true,
            sex,
          });
        }
      }
    }
    out.push({ id: s, rows });
  }
  return out;
}

export function hashSurveys(surveys: readonly InventedSurvey[]): string {
  const lines: string[] = [];
  for (const s of surveys) {
    for (const r of s.rows) {
      lines.push([s.id, r.stratum, r.cluster, r.weight, r.sex === 'boy' ? 1 : 2, r.x ?? 'NA'].join(','));
    }
  }
  return sha256Hex(encoder.encode(lines.join('\n')));
}

/** Generates `count` deterministic samples of heights and z-scores for comparing with `nipnTK`. */
export function inventedSamples(count = 60, seed = 202603): InventedSample[] {
  const u = mulberry32(seed);
  const nrm = normalFrom(u);
  const out: InventedSample[] = [];
  for (let i = 0; i < count; i++) {
    const m = 30 + Math.floor(u() * 400);
    const heap = u() * 0.4;
    const heights: number[] = [];
    const zValues: number[] = [];
    for (let j = 0; j < m; j++) {
      const v = 50 + u() * 60;
      const h = u() < heap ? Math.round(v * 2) / 2 : Math.round(v * 10) / 10;
      heights.push(Number(h.toFixed(1)));
      zValues.push(Number(nrm().toFixed(4)));
    }
    out.push({ id: i, heights, zValues });
  }
  return out;
}

export function hashSamples(samples: readonly InventedSample[]): string {
  const lines: string[] = [];
  for (const s of samples) {
    for (let j = 0; j < s.heights.length; j++) {
      lines.push(`${s.id},${s.heights[j]},${s.zValues[j]}`);
    }
  }
  return sha256Hex(encoder.encode(lines.join('\n')));
}
