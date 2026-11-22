"use client";

import { useState, type PointerEvent } from "react";

const dayFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const full = new Intl.NumberFormat("en-US");

/**
 * The subscriber line on the "Your channel" card. It draws itself in, and
 * running the pointer along it reads out that day's count and the change
 * from the day before.
 */
export function Sparkline({ points, unit = "subscribers" }: { points: { day: string; value: number }[]; unit?: string }) {
  const [at, setAt] = useState<number | null>(null);
  if (points.length < 2) return <div className="home-spark home-spark-empty">Growth chart fills in after a few daily syncs.</div>;

  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const xy = values.map((v, i) => [(i / (values.length - 1)) * 100, 92 - ((v - min) / span) * 80] as const);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
  const [lastX, lastY] = xy.at(-1)!;

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    const r = event.currentTarget.getBoundingClientRect();
    const share = Math.min(Math.max((event.clientX - r.left) / r.width, 0), 1);
    setAt(Math.round(share * (points.length - 1)));
  };

  const point = at === null ? null : points[at]!;
  const [x, y] = at === null ? [lastX, lastY] : xy[at]!;
  const change = at !== null && at > 0 ? points[at]!.value - points[at - 1]!.value : null;

  return (
    <div className="home-spark sp" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setAt(null)} data-scrubbing={point ? "" : undefined}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d={`${line} L100,100 L0,100 Z`} className="home-spark-area sp-area" />
        <path d={line} className="home-spark-line sp-line" vectorEffect="non-scaling-stroke" pathLength={1} />
      </svg>
      {point ? <span className="sp-rule" style={{ left: `${x}%` }} aria-hidden="true" /> : null}
      <span className="home-spark-dot sp-dot" style={{ left: `${x}%`, top: `${y}%` }} />
      {point ? (
        <span className="sp-read" style={{ left: `${Math.min(Math.max(x, 18), 82)}%` }}>
          <strong>{full.format(point.value)}</strong> {unit}
          <span>
            {dayFmt.format(new Date(point.day))}
            {change !== null ? ` · ${change >= 0 ? "+" : "−"}${full.format(Math.abs(change))}` : ""}
          </span>
        </span>
      ) : null}
    </div>
  );
}
