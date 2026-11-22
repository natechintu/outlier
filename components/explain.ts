import { formatCompact, formatMultiplier, formatPercent, hoursSince } from "@/lib/format";

/**
 * What a number means and how it was worked out, shown in a small card when
 * the number is hovered or focused (components/explain-layer.tsx draws it).
 * Server and client components alike just spread `explain(...)` onto the
 * element that shows the number.
 */
export interface Explanation {
  /** What the number is, e.g. "Outlier score". */
  title: string;
  /** The working, one line each: ["Views", "412K"]. */
  rows?: [string, string][];
  /** The answer the working arrives at: ["Score", "4.3×"]. */
  result?: [string, string];
  /** One plain sentence on what it means for you. */
  note?: string;
  /** Paint the result in the outlier colour. */
  signal?: boolean;
}

/**
 * Props that mark an element as explained. `focusable` adds it to the tab
 * order; leave it off when the element sits inside a link or button already.
 */
export function explain(e: Explanation, focusable = true): Record<string, string | number> {
  return focusable ? { "data-xp": JSON.stringify(e), tabIndex: 0 } : { "data-xp": JSON.stringify(e) };
}

const days = (iso: string) => Math.max(hoursSince(iso) / 24, 1 / 24);

/* ---------------------------------------------------------------------------
   The explanations every page shares, so a number means the same thing
   wherever it shows up.
--------------------------------------------------------------------------- */

export function explainScore(views: number, typical: number | null, score: number | null): Explanation {
  if (score === null || !typical) {
    return { title: "Outlier score", note: "How many times its channel's usual views this video got. It appears once the channel has enough uploads to know what usual is." };
  }
  return {
    title: "Outlier score",
    rows: [
      ["This video's views", formatCompact(views)],
      ["Channel's usual views", formatCompact(typical)],
    ],
    result: ["Views ÷ usual", formatMultiplier(score)],
    note:
      score >= 3
        ? "A big breakout: the idea pulled far more than this channel normally gets."
        : score >= 1.5
          ? "Beating the channel's normal. Something about it worked better than usual."
          : score >= 0.8
            ? "About what this channel normally gets."
            : "Under this channel's normal views.",
    signal: score >= 1.5,
  };
}

export function explainPerDay(views: number, publishedAt: string, perDay: number | null): Explanation {
  const age = days(publishedAt);
  return {
    title: "Views per day",
    rows: [
      ["Views", formatCompact(views)],
      ["Days since upload", age < 1 ? "under 1" : formatCompact(Math.round(age))],
    ],
    result: ["Views ÷ days", formatCompact(perDay ?? views / age)],
    note: "An average over its whole life, so an older video that's still pulling views keeps a high number.",
  };
}

export function explainTypical(typical: number | null, uploads: number): Explanation {
  return {
    title: "Typical views",
    rows: [["Uploads looked at", String(uploads)]],
    result: ["Middle value", formatCompact(typical)],
    note: "Line the recent uploads up by views and take the one in the middle. One huge hit can't drag it up the way an average would.",
  };
}

export function explainEngagement(rate: number | null): Explanation {
  return {
    title: "Engagement",
    rows: [["Likes + comments", "per video"], ["÷ views", "per video"]],
    result: ["Average", formatPercent(rate)],
    note: "How many viewers bothered to like or comment. Around 4% is healthy for Shorts.",
  };
}

export function explainHitRate(hits: number, of: number): Explanation {
  return {
    title: "Hit rate",
    rows: [
      ["Uploads at 2× usual or more", String(hits)],
      ["Uploads looked at", String(of)],
    ],
    result: ["Hits ÷ uploads", of ? `${Math.round((hits / of) * 100)}%` : "—"],
    note: "How often this channel lands a breakout. A high hit rate means the format is reliable, not a one-off.",
  };
}

export function explainGain(label: string, value: number | null, window: string): Explanation {
  return {
    title: label,
    rows: [["Window", window]],
    result: ["Gained", value === null ? "—" : `${value >= 0 ? "+" : "−"}${formatCompact(Math.abs(value))}`],
    note: "Added up from the daily snapshots. Drops from deleted or private videos are left out, so it only counts real new views.",
  };
}
