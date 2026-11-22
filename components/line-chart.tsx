"use client";

import { useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

export interface LinePoint {
  /** ISO timestamp */
  t: string;
  value: number;
}

const WIDTH = 640;
const HEIGHT = 220;
const PAD = { top: 12, right: 16, bottom: 28, left: 56 };
const DAY = 86_400_000;

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("en-US");
const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const longDate = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const RANGES = [
  { key: "7d", label: "7D", days: 7 },
  { key: "30d", label: "30D", days: 30 },
  { key: "90d", label: "90D", days: 90 },
  { key: "all", label: "All", days: Infinity },
] as const;
type RangeKey = (typeof RANGES)[number]["key"];

function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) {
    const pad = Math.max(Math.abs(min) * 0.01, 1);
    min -= pad;
    max += pad;
  }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 0.5; v += step) ticks.push(v);
  return ticks;
}

const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${compact.format(Math.abs(n))}`;

/**
 * Single-series line chart you can scrub: run the pointer (or the arrow keys)
 * along it and the headline reads out that day, with the change from the day
 * before and from the start of the range. 7D / 30D / 90D / All reshape the
 * line in place rather than redrawing it. Table fallback underneath.
 */
export function LineChart({ points: all, label }: { points: LinePoint[]; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const sorted = useMemo(() => all.toSorted((a, b) => Date.parse(a.t) - Date.parse(b.t)), [all]);
  const spanDays = sorted.length > 1 ? (Date.parse(sorted.at(-1)!.t) - Date.parse(sorted[0]!.t)) / DAY : 0;
  // Only offer ranges that show something different from the next one up.
  const ranges = RANGES.filter((r, i) => r.key === "all" || (spanDays > r.days && (i === 0 || spanDays > RANGES[i - 1]!.days)));
  const [range, setRange] = useState<RangeKey>(spanDays > 45 ? "30d" : "all");
  const active = ranges.find((r) => r.key === range) ?? ranges.at(-1)!;
  const windowDays: number = active.days;

  const geometry = useMemo(() => {
    const end = sorted.length ? Date.parse(sorted.at(-1)!.t) : 0;
    const from = windowDays === Infinity ? -Infinity : end - windowDays * DAY;
    const points = sorted.filter((p) => Date.parse(p.t) >= from);
    const times = points.map((p) => Date.parse(p.t));
    const values = points.map((p) => p.value);
    const ticks = niceTicks(Math.min(...values), Math.max(...values));
    const yMin = ticks[0]!;
    const yMax = ticks.at(-1)!;
    const tMin = Math.min(...times);
    const tMax = Math.max(...times);
    const x = (t: number) =>
      PAD.left + (tMax === tMin ? (WIDTH - PAD.left - PAD.right) / 2 : ((t - tMin) / (tMax - tMin)) * (WIDTH - PAD.left - PAD.right));
    const y = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin || 1)) * (HEIGHT - PAD.top - PAD.bottom);
    const coords = points.map((p, i) => ({ x: x(times[i]!), y: y(p.value) }));
    // Every range draws the same number of points (the extra ones stacked on the first),
    // so switching ranges can morph one line into the next instead of swapping it.
    const padded = coords.length ? [...Array.from({ length: Math.max(sorted.length - coords.length, 0) }, () => coords[0]!), ...coords] : [];
    const line = padded.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
    const baseY = HEIGHT - PAD.bottom;
    const area = padded.length > 1 ? `${line} L${padded.at(-1)!.x.toFixed(1)},${baseY} L${padded[0]!.x.toFixed(1)},${baseY} Z` : "";
    const xLabels = coords.length > 1 ? [0, Math.floor((coords.length - 1) / 2), coords.length - 1] : [0];
    return { points, ticks, y, coords, line, area, xLabels: [...new Set(xLabels)] };
  }, [sorted, windowDays]);

  if (sorted.length === 0) return <p className="muted">No history yet. It builds up with each daily sync.</p>;

  const { points, coords } = geometry;
  const pick = (clientX: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = ((clientX - rect.left) / rect.width) * WIDTH;
    let best = 0;
    coords.forEach((c, i) => {
      if (Math.abs(c.x - px) < Math.abs(coords[best]!.x - px)) best = i;
    });
    setHover(best);
  };
  const onMove = (event: PointerEvent<SVGSVGElement>) => pick(event.clientX);
  const onKey = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const step = event.key === "ArrowRight" ? 1 : -1;
    setHover((h) => Math.min(Math.max((h ?? (step > 0 ? -1 : points.length)) + step, 0), points.length - 1));
  };

  const at = hover === null ? points.length - 1 : Math.min(hover, points.length - 1);
  const point = points[at]!;
  const coord = coords[at]!;
  const first = points[0]!;
  const prev = at > 0 ? points[at - 1]! : null;
  const sinceStart = point.value - first.value;
  const last = coords.at(-1)!;

  return (
    <div className="chart lc" data-scrubbing={hover !== null ? "" : undefined}>
      <div className="lc-head">
        <div className="lc-readout" aria-live="polite">
          <strong>{full.format(point.value)}</strong>
          <span className="lc-change" data-dir={sinceStart > 0 ? "up" : sinceStart < 0 ? "down" : "flat"}>
            {signed(sinceStart)} since {dateFmt.format(new Date(first.t))}
          </span>
          <span className="lc-when">
            {hover === null ? `Latest · ${dateFmt.format(new Date(point.t))}` : longDate.format(new Date(point.t))}
            {prev && hover !== null ? ` · ${signed(point.value - prev.value)} from the reading before` : ""}
          </span>
        </div>
        {ranges.length > 1 ? (
          <div className="vv-seg lc-ranges" role="tablist" aria-label="Range" style={{ "--n": ranges.length, "--i": ranges.indexOf(active) } as CSSProperties}>
            <span className="vv-seg-ink" aria-hidden="true" />
            {ranges.map((r) => (
              <button
                key={r.key}
                type="button"
                role="tab"
                aria-selected={r.key === active.key}
                aria-current={r.key === active.key ? "true" : undefined}
                className="vv-seg-opt"
                onClick={() => {
                  setRange(r.key);
                  setHover(null);
                }}
              >
                {r.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        tabIndex={0}
        aria-label={`${label} over time. Use the arrow keys to step through the readings.`}
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHover(null)}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
      >
        <g className="lc-axis" key={active.key}>
          {geometry.ticks.map((tick) => (
            <g key={tick}>
              <line x1={PAD.left} x2={WIDTH - PAD.right} y1={geometry.y(tick)} y2={geometry.y(tick)} stroke="var(--grid)" strokeWidth={1} />
              <text x={PAD.left - 8} y={geometry.y(tick)} textAnchor="end" dominantBaseline="middle" fontSize={11} fill="var(--text-muted)">
                {compact.format(tick)}
              </text>
            </g>
          ))}
          {geometry.xLabels.map((i) => (
            <text
              key={i}
              x={coords[i]!.x}
              y={HEIGHT - 8}
              textAnchor={geometry.xLabels.length === 1 ? "middle" : i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}
              fontSize={11}
              fill="var(--text-muted)"
            >
              {dateFmt.format(new Date(points[i]!.t))}
            </text>
          ))}
        </g>
        {geometry.area ? <path className="lc-area" d={geometry.area} style={{ d: `path("${geometry.area}")` } as CSSProperties} fill="var(--accent-wash)" /> : null}
        <path
          className="lc-line"
          d={geometry.line}
          style={{ d: `path("${geometry.line}")` } as CSSProperties}
          pathLength={1}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {/* Past the scrub point the line dims, so what's ahead reads as "later". */}
        {hover !== null ? <rect className="lc-veil" x={coord.x} y={PAD.top} width={Math.max(WIDTH - PAD.right - coord.x, 0)} height={HEIGHT - PAD.top - PAD.bottom} /> : null}
        <circle className="lc-end" cx={last.x} cy={last.y} r={4} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />
        {hover !== null ? (
          <g className="lc-cursor" style={{ transform: `translateX(${coord.x}px)` }}>
            <line x1={0} x2={0} y1={PAD.top} y2={HEIGHT - PAD.bottom} stroke="var(--axis)" strokeWidth={1} />
          </g>
        ) : null}
        {hover !== null ? <circle className="lc-dot" cx={coord.x} cy={coord.y} r={5} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} /> : null}
      </svg>
      <details style={{ marginTop: 8 }}>
        <summary className="muted" style={{ cursor: "pointer", fontSize: 12 }}>
          View as table
        </summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th className="num">{label}</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((p) => (
                <tr key={p.t}>
                  <td>{new Date(p.t).toLocaleString()}</td>
                  <td className="num">{full.format(p.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
