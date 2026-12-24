// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Desktop left-column full measuring board (cm).
 * Graduations are drawn in SVG (stopping at the wooden edge, never touching 10 cm numbers);
 * child marks are drawn cleanly on canvas (hatched at 45 deg when the error experiment is active).
 */
import { useEffect, useRef } from 'preact/hooks';

interface FullRulerProps {
  heights: readonly number[];
  hatched: boolean;
  label: string;
}

export function FullRuler({ heights, hatched, label }: FullRulerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Determine cm bounds cleanly rounded to whole centimetres (56 to 111 for Kabul).
  let minCm = 56;
  let maxCm = 111;
  if (heights.length > 0) {
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    for (const h of heights) {
      if (h < lo) lo = h;
      if (h > hi) hi = h;
    }
    minCm = Math.max(40, Math.floor(lo) - 1);
    maxCm = Math.min(130, Math.ceil(hi) + 1);
    if (maxCm - minCm < 15) maxCm = minCm + 15;
  }

  const mmPx = 2.35;
  const topPad = 20;
  const rw = 92;
  const edgeW = 4;
  const totalWidth = 368;
  const startTenths = minCm * 10;
  const endTenths = maxCm * 10;
  const totalHeight = Math.round((endTenths - startTenths) * mmPx + topPad * 2);

  // Count heights per tenth of a cm
  const counts = new Map<number, number>();
  let maxRowCount = 1;
  for (const h of heights) {
    const t = Math.round(h * 10);
    if (t < startTenths || t > endTenths) continue;
    const next = (counts.get(t) ?? 0) + 1;
    counts.set(t, next);
    if (next > maxRowCount) maxRowCount = next;
  }

  const scaleFactor = heights.length > 5000 ? Math.ceil(heights.length / 2500) : 1;
  const maxMarks = Math.ceil(maxRowCount / scaleFactor);
  const availW = totalWidth - (rw + edgeW + 16);
  const pitch = Math.min(22, Math.max(6, availW / Math.max(1, maxMarks)));
  const strokeLen = Math.min(18, Math.max(4, pitch * 0.8));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = totalWidth - (rw + edgeW);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(totalHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, totalHeight);

    const style = getComputedStyle(document.documentElement);
    const color = (style.getPropertyValue(hatched ? '--ink-2' : '--ink') || '#16181A').trim();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';

    for (const [tenths, count] of counts) {
      const y = topPad + (tenths - startTenths) * mmPx;
      const marks = Math.ceil(count / scaleFactor);
      for (let j = 0; j < marks; j++) {
        const x0 = 10 + j * pitch;
        const jitter = (((j * 37 + tenths) % 5) - 2) * 0.18;
        ctx.beginPath();
        if (hatched) {
          ctx.moveTo(x0, y + 2);
          ctx.lineTo(x0 + strokeLen * 0.75, y - 2);
        } else {
          ctx.moveTo(x0, y + jitter);
          ctx.lineTo(x0 + strokeLen, y - jitter);
        }
        ctx.stroke();
      }
    }
  }, [heights, hatched, minCm, maxCm, totalHeight, pitch, strokeLen, scaleFactor]);

  const ticks: preact.JSX.Element[] = [];
  for (let k = startTenths; k <= endTenths; k++) {
    const y = topPad + (k - startTenths) * mmPx;
    const isTen = k % 100 === 0;
    const isCm = k % 10 === 0;
    const isHalf = k % 5 === 0;
    // Graduation lengths (13/24/36/44 px) keep the 30 px number column clear so 60/70/80 never collide.
    const len = isTen ? 44 : isCm ? 36 : isHalf ? 24 : 13;
    const sw = isTen ? 2 : isCm ? 1.6 : 0.8;
    ticks.push(
      <line key={`t${k}`} x1={rw - len} x2={rw} y1={y} y2={y} stroke="var(--ink)" stroke-width={sw} />,
    );
    if (isCm) {
      ticks.push(
        <text
          key={`n${k}`}
          x={6}
          y={y + (isTen ? 7 : 6)}
          font-size={isTen ? 22 : 17}
          font-weight={600}
          fill="var(--ink)"
        >
          {k / 10}
        </text>,
      );
    }
  }

  return (
    <div class="full-ruler-col">
      <div
        role="img"
        style={{ position: 'relative', width: `${totalWidth}px`, height: `${totalHeight}px` }}
        aria-label={label}
      >
        <svg
          width={rw + edgeW}
          height={totalHeight}
          viewBox={`0 0 ${rw + edgeW} ${totalHeight}`}
          style={{ display: 'block', position: 'absolute', insetBlockStart: 0, insetInlineStart: 0 }}
          aria-hidden="true"
        >
          <rect x={0} y={0} width={rw} height={totalHeight} fill="var(--panel)" />
          <rect x={rw} y={0} width={edgeW} height={totalHeight} fill="var(--wood)" />
          {ticks}
        </svg>
        <canvas
          ref={canvasRef}
          style={{
            position: 'absolute',
            insetBlockStart: 0,
            insetInlineStart: `${rw + edgeW}px`,
            width: `${totalWidth - (rw + edgeW)}px`,
            height: `${totalHeight}px`,
            pointerEvents: 'none',
          }}
        />
      </div>
    </div>
  );
}
