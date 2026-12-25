// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The folded ruler: one centimetre (0..9 tenths, or 0..9 mm for MUAC-only files).
 * Animates once from unfolded positions to folded decimal rows over 900 ms (honouring reduced motion),
 * groups strokes in tens, shows the exact simultaneous 95% binomial chance band, and supports
 * click/keyboard digit selection plus an accessible table toggle.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { chanceBand, lastDigit } from '../../core/index.ts';
import { dicts, fmt, fmtInt, fmtPct, type Lang } from '../../i18n/index.ts';

export interface FoldedItem {
  row: number;
  value: number;
  unitLabel?: string | null;
}

interface FoldedRulerProps {
  items: readonly FoldedItem[];
  unit: 'tenth' | 'whole';
  lang: Lang;
  hatched: boolean;
  unitKind: 'team' | 'cluster' | null;
}

export function FoldedRuler({ items, unit, lang, hatched, unitKind }: FoldedRulerProps) {
  const t = dicts[lang];
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [folded, setFolded] = useState(true);
  const [progress, setProgress] = useState(1);
  const [selected, setSelected] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const [width, setWidth] = useState(700);
  const firstRunRef = useRef(true);

  useEffect(() => {
    const el = boardRef.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(300, Math.floor(el.clientWidth)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Prepare per-digit counts, slots, and unfolded y positions
  const data = useMemo(() => {
    const n = items.length;
    const scaleFactor = n > 5000 ? Math.ceil(n / 2500) : 1;
    const counts = new Array<number>(10).fill(0);
    const unitPerDigit: Map<string, number>[] = Array.from({ length: 10 }, () => new Map());
    let minVal = Number.POSITIVE_INFINITY;
    let maxVal = Number.NEGATIVE_INFINITY;
    for (const item of items) {
      if (item.value < minVal) minVal = item.value;
      if (item.value > maxVal) maxVal = item.value;
      const d = lastDigit(item.value, unit);
      counts[d] = (counts[d] ?? 0) + 1;
      if (item.unitLabel) {
        const m = unitPerDigit[d] as Map<string, number>;
        m.set(item.unitLabel, (m.get(item.unitLabel) ?? 0) + 1);
      }
    }
    const span = Math.max(1, maxVal - minVal);
    const maxCount = Math.max(1, ...counts);
    const band = n > 0 ? chanceBand(n, 10) : { low: 0, high: 0 };

    // Build strokes (sampled by scaleFactor for > 5000 rows)
    const digitIndex = new Array<number>(10).fill(0);
    const strokes: { digit: number; slot: number; rawFrac: number; row: number }[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i] as FoldedItem;
      const d = lastDigit(item.value, unit);
      // Thin each digit independently. A fixed stride through sorted rows can erase entire digits.
      const slot = digitIndex[d] ?? 0;
      digitIndex[d] = slot + 1;
      if (slot % scaleFactor !== 0) continue;
      strokes.push({
        digit: d,
        slot: slot / scaleFactor,
        rawFrac: (item.value - minVal) / span,
        row: item.row,
      });
    }
    const maxSlots = Math.max(1, Math.ceil(maxCount / scaleFactor));
    return { n, counts, unitPerDigit, maxCount, maxSlots, band, strokes, scaleFactor };
  }, [items, unit]);

  // Animate fold once on initial load (and when user clicks Unfold / Fold)
  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setProgress(folded ? 1 : 0);
      firstRunRef.current = false;
      return;
    }
    const startVal = firstRunRef.current ? 0 : folded ? 0 : 1;
    const endVal = folded ? 1 : 0;
    firstRunRef.current = false;
    const duration = 900;
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      // Cubic ease-out
      const eased = 1 - (1 - p) ** 3;
      setProgress(startVal + (endVal - startVal) * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [folded]);

  const isDesktop = width >= 600;
  const rowH = isDesktop ? 26 : 24;
  const topPad = 6;
  const boardH = rowH * 10 + topPad * 2;
  const edgeX = isDesktop ? 88 : 66;
  const edgeW = isDesktop ? 4 : 3;
  const marksStart = edgeX + edgeW + 8;
  const countSpace = 54;

  // Pitch includes a 1-pitch gap after every 10th stroke so lines can be counted
  const maxVisualUnits = data.maxSlots + Math.floor(Math.max(0, data.maxSlots - 1) / 10);
  const availMarksW = Math.max(80, width - marksStart - countSpace);
  const pitch = availMarksW / Math.max(1, maxVisualUnits);
  const xForCount = (c: number) => {
    const slots = Math.ceil(c / data.scaleFactor);
    return marksStart + (slots + Math.floor(Math.max(0, slots - 1) / 10)) * pitch;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(boardH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, boardH);

    const style = getComputedStyle(document.documentElement);
    const ink = (style.getPropertyValue('--ink') || '#16181A').trim();
    const ink2 = (style.getPropertyValue('--ink-2') || '#4A4F55').trim();
    const panel = (style.getPropertyValue('--panel') || '#F3F4F5').trim();
    const wood = (style.getPropertyValue('--wood') || '#B9782F').trim();

    // Chance band behind marks (only when folded)
    if (progress > 0.25 && data.n >= 10) {
      const bx0 = xForCount(data.band.low);
      const bx1 = Math.min(width - countSpace + 12, xForCount(data.band.high));
      if (bx1 > bx0) {
        ctx.save();
        ctx.globalAlpha = progress;
        ctx.fillStyle = panel;
        ctx.fillRect(bx0, 0, bx1 - bx0, boardH);
        ctx.restore();
      }
    }

    // Selected row subtle highlight strip
    if (selected !== null) {
      ctx.fillStyle = panel;
      ctx.fillRect(marksStart - 4, topPad + selected * rowH, width - marksStart, rowH);
    }

    const strokeW = Math.max(0.9, Math.min(2.2, pitch * 0.54));
    const halfH = rowH * 0.3;
    ctx.lineWidth = strokeW;
    ctx.lineCap = 'round';

    for (const s of data.strokes) {
      const targetY = topPad + s.digit * rowH + rowH / 2;
      const startY = topPad + s.rawFrac * (rowH * 10 - 8) + 4;
      const y = startY + (targetY - startY) * progress;
      const gaps = Math.floor(s.slot / 10);
      const x = marksStart + (s.slot + gaps) * pitch + pitch / 2;
      // Deterministic tiny hand-made tilt from row number
      const j = (((s.row * 7919 + s.digit * 31) % 7) - 3) * 0.28;
      ctx.strokeStyle = selected !== null && selected === s.digit ? wood : hatched ? ink2 : ink;
      ctx.beginPath();
      if (hatched) {
        ctx.moveTo(x - halfH * 0.45, y + halfH * 0.7);
        ctx.lineTo(x + halfH * 0.45, y - halfH * 0.7);
      } else {
        ctx.moveTo(x + j * 0.18, y - halfH + j);
        ctx.lineTo(x - j * 0.18, y + halfH + j);
      }
      ctx.stroke();
    }
  }, [data, width, boardH, rowH, pitch, marksStart, progress, hatched, selected]);

  const expectedPerDigit = Math.round(data.n / 10);
  const selectedTopUnits = useMemo(() => {
    if (selected === null || !unitKind) return '';
    const m = data.unitPerDigit[selected];
    if (!m || m.size === 0) return '';
    const top = [...m.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([u, c]) =>
        unitKind === 'team'
          ? `${fmt(t.tonight.teamUnit, { u })} (${c})`
          : `${fmt(t.tonight.clusterUnit, { u })} (${c})`,
      );
    return fmt(t.ruler.topUnits, { units: top.join(', ') });
  }, [selected, data, unitKind, t]);

  const bandText = fmt(t.ruler.band, { a: fmtInt(data.band.low, lang), b: fmtInt(data.band.high, lang) });
  // Centred under the band, but never past the edge: about 3.4 px for half a letter at this size.
  const bandMidX = Math.min(
    width - bandText.length * 3.4,
    Math.max(marksStart + 70, (xForCount(data.band.low) + xForCount(data.band.high)) / 2),
  );

  return (
    <div class="folded-wrap">
      <div class="folded-board" ref={boardRef} style={{ height: `${boardH + 22}px` }}>
        <canvas
          ref={canvasRef}
          style={{
            display: 'block',
            position: 'absolute',
            insetBlockStart: 0,
            insetInlineStart: 0,
            width: `${width}px`,
            height: `${boardH}px`,
          }}
        />
        <svg
          width={width}
          height={boardH + 24}
          viewBox={`0 0 ${width} ${boardH + 24}`}
          style={{ display: 'block', position: 'relative', zIndex: 2, pointerEvents: 'none' }}
          role="img"
          aria-label={unit === 'whole' ? t.rates.tapeTitle : t.ruler.foldedTitle}
        >
          <rect x={0} y={0} width={edgeX} height={boardH} fill="var(--panel)" />
          <rect x={edgeX} y={0} width={edgeW} height={boardH} fill="var(--wood)" />
          {data.counts.map((count, d) => {
            const y = topPad + d * rowH + rowH / 2;
            const isMajor = d === 0 || d === 5;
            const len = d === 0 ? 34 : d === 5 ? 26 : 14;
            const countX = Math.min(width - 42, xForCount(count) + 8);
            return (
              <g key={d}>
                <line
                  x1={edgeX - len}
                  x2={edgeX}
                  y1={y}
                  y2={y}
                  stroke="var(--ink)"
                  stroke-width={isMajor ? 2.5 : 1.5}
                />
                <text
                  x={10}
                  y={y + (isMajor ? 7 : 5)}
                  font-size={isMajor ? 21 : 14}
                  font-weight={isMajor ? 600 : 500}
                  fill="var(--ink)"
                  class="num"
                >
                  {d}
                </text>
                {progress > 0.85 && (
                  <text
                    x={countX}
                    y={y + 5}
                    font-size={15}
                    font-weight={600}
                    fill="var(--ink-2)"
                    opacity={Math.min(1, (progress - 0.85) / 0.15)}
                    class="num"
                  >
                    {fmtInt(count, lang)}
                  </text>
                )}
              </g>
            );
          })}
          {data.n >= 10 && progress > 0.85 && (
            <text
              x={bandMidX}
              y={boardH + 17}
              text-anchor="middle"
              font-size={14}
              fill="var(--ink-2)"
              opacity={Math.min(1, (progress - 0.85) / 0.15)}
            >
              {bandText}
            </text>
          )}
        </svg>
        {data.counts.map((count, d) => (
          <button
            key={`btn-${d}`}
            ref={(el) => {
              btnRefs.current[d] = el;
            }}
            type="button"
            aria-pressed={selected === d}
            aria-label={`${d}: ${fmtInt(count, lang)}`}
            onClick={() => setSelected(selected === d ? null : d)}
            onKeyDown={(e) => {
              let next: number | null = null;
              if (e.key === 'ArrowDown') next = (d + 1) % 10;
              else if (e.key === 'ArrowUp') next = (d + 9) % 10;
              else if (e.key === 'Home') next = 0;
              else if (e.key === 'End') next = 9;
              if (next !== null) {
                e.preventDefault();
                setSelected(next);
                btnRefs.current[next]?.focus();
              }
            }}
            style={{
              position: 'absolute',
              insetBlockStart: `${topPad + d * rowH}px`,
              insetInlineStart: 0,
              width: '100%',
              height: `${rowH}px`,
              background: 'transparent',
              border: 0,
              padding: 0,
              cursor: 'pointer',
              zIndex: 3,
            }}
          />
        ))}
      </div>

      {selected !== null && (
        <p class="digit-detail" role="status">
          {fmt(unit === 'tenth' ? t.ruler.digitLine : t.ruler.armLine, {
            count: fmtInt(data.counts[selected] ?? 0, lang),
            d: selected,
            expected: fmtInt(expectedPerDigit, lang),
          })}{' '}
          {selectedTopUnits}
        </p>
      )}

      <div class="folded-controls no-print">
        <button type="button" class="btn btn-secondary btn-small" onClick={() => setFolded((f) => !f)}>
          {folded ? t.ruler.unfold : t.ruler.fold}
        </button>
        <button type="button" class="btn btn-ghost btn-small" onClick={() => setShowTable((s) => !s)}>
          {showTable ? t.ruler.hideTable : t.ruler.showTable}
        </button>
        {data.scaleFactor > 1 && (
          <span style={{ fontSize: '14px', color: 'var(--ink-2)' }}>
            {fmt(t.sub.oneMark, { k: data.scaleFactor })}
          </span>
        )}
      </div>

      {showTable && (
        <div
          class="table-scroll"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable table must be keyboard-focusable
          tabIndex={0}
          style={{ paddingInline: '16px', marginBlockStart: '8px' }}
        >
          <table class="data-table">
            <thead>
              <tr>
                <th>{unit === 'tenth' ? '0.x cm' : 'x mm'}</th>
                <th class="num-cell">n</th>
                <th class="num-cell">%</th>
              </tr>
            </thead>
            <tbody>
              {data.counts.map((c, d) => (
                <tr key={d}>
                  <td class="num">{d}</td>
                  <td class="num-cell num">{fmtInt(c, lang)}</td>
                  <td class="num-cell num">{fmtPct(data.n > 0 ? (100 * c) / data.n : 0, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
