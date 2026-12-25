// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * One check on its own scale: a box per band with the points it gives, the limits written underneath, and a pointer at
 * this survey's value. The bands are equally wide, because the limits themselves (0.001, 0.05, 0.1) cannot be drawn to
 * scale. The points come from `pointsFor`, so the picture cannot disagree with the total.
 */
import { type CheckKey, pointsFor } from '../../core/index.ts';
import { fmtNum, type Lang } from '../../i18n/index.ts';

const P = { edges: [0.001, 0.05, 0.1], from: 0, to: 0.3, digits: [3, 2, 1] };
const SHAPE = { edges: [-0.6, -0.4, -0.2, 0.2, 0.4, 0.6], from: -0.8, to: 0.8, digits: [1, 1, 1, 1, 1, 1] };
const DIGITS = { edges: [7, 12, 20], from: 0, to: 30, digits: [0, 0, 0] };

const SCALES: Record<CheckKey, { edges: number[]; from: number; to: number; digits: number[] }> = {
  flagged: { edges: [2.5, 5, 7.5], from: 0, to: 10, digits: [1, 1, 1] },
  sexRatio: P,
  ageRatio: P,
  digitsWeight: DIGITS,
  digitsHeight: DIGITS,
  digitsMuac: DIGITS,
  spread: { edges: [0.8, 0.85, 0.9, 1.1, 1.15, 1.2], from: 0.7, to: 1.3, digits: [1, 2, 1, 1, 2, 1] },
  skew: SHAPE,
  kurtosis: SHAPE,
  clumping: { edges: [0.001, 0.01, 0.05], from: 0, to: 0.3, digits: [3, 2, 2] },
};

export function BandScale({
  check,
  value,
  points,
  lang,
}: {
  check: CheckKey;
  value: number;
  points: number;
  lang: Lang;
}) {
  const { edges, from, to, digits } = SCALES[check];
  const stops = [from, ...edges, to];
  const bands = edges.length + 1;
  const pointsIn = (i: number) => pointsFor(check, ((stops[i] as number) + (stops[i + 1] as number)) / 2);
  const shown = check.startsWith('digits') ? Math.round(value) : value;
  let at = edges.filter((edge) => shown > edge).length;
  // A value exactly on a limit belongs to whichever side the guide gives it.
  if (pointsIn(at) !== points && edges[at] === shown) at++;
  const low = stops[at] as number;
  const high = stops[at + 1] as number;
  const within = Math.max(0.08, Math.min(0.92, (shown - low) / (high - low)));
  const width = 288 / bands;
  const x = 6 + (at + within) * width;
  return (
    <svg viewBox="0 0 300 50" class="band-scale" aria-hidden="true">
      {Array.from({ length: bands }, (_, i) => {
        const p = pointsIn(i);
        return (
          <g key={i}>
            <rect
              x={6 + i * width}
              y={12}
              width={width}
              height={20}
              fill={p === 0 ? 'var(--paper)' : 'var(--panel)'}
              stroke={p === 0 ? 'var(--ink)' : 'var(--hair)'}
              stroke-width={p === 0 ? 1.5 : 1}
            />
            <text
              x={6 + (i + 0.5) * width}
              y={26.5}
              text-anchor="middle"
              font-size={13}
              font-weight={i === at ? 700 : 400}
              fill={i === at ? 'var(--ink)' : 'var(--ink-2)'}
              class="num"
            >
              {p}
            </text>
          </g>
        );
      })}
      {edges.map((edge, i) => (
        <text
          key={edge}
          x={6 + (i + 1) * width}
          y={46}
          text-anchor="middle"
          font-size={12}
          fill="var(--ink-2)"
          class="num"
        >
          {fmtNum(edge, lang, digits[i] ?? 1)}
        </text>
      ))}
      <path d={`M${x - 5} 2h10l-5 9z`} fill="var(--ink)" />
    </svg>
  );
}
