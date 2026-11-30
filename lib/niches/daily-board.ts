import "server-only";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { createLogger } from "@/lib/core/logger";
import type { DiscoveredNiche, DiscoverFormat } from "@/lib/niches/discover";

/**
 * The Discover board as it stood each day, so today's ranking can say what
 * moved since yesterday. The first board worked out on a (UTC) day is that
 * day's ranking; later ones the same day leave it alone. Kept on disk beside
 * the saved boards (lib/niches/board-process.ts), which survives deploys.
 */

const log = createLogger({ module: "niches.daily-board" });
/** A week back, plus today. */
const KEEP_DAYS = 8;

/** What ranking a niche takes, without the examples and notes that make a board heavy. */
export type DayNiche = Pick<DiscoveredNiche, "term" | "category" | "rpmTier" | "scores" | "total">;

interface DayFile {
  days: Record<string, DayNiche[]>;
}

const fileFor = (format: DiscoverFormat) => path.join(process.cwd(), ".next", "cache", "niche-board", `days-${format}.json`);

/** "2026-11-30" for a time, in UTC. */
export const dayOf = (at: number | Date) => new Date(at).toISOString().slice(0, 10);

async function read(format: DiscoverFormat): Promise<DayFile> {
  try {
    const parsed = JSON.parse(await readFile(fileFor(format), "utf8")) as Partial<DayFile>;
    return parsed.days && typeof parsed.days === "object" ? { days: parsed.days } : { days: {} };
  } catch {
    // None yet, or half-written: start over rather than fail the board.
    return { days: {} };
  }
}

/** Keep a board as its day's ranking, if that day has none yet. */
export async function recordDay(format: DiscoverFormat, niches: readonly DiscoveredNiche[], at: number): Promise<void> {
  if (niches.length === 0) return;
  const day = dayOf(at);
  const file = await read(format);
  if (file.days[day]) return;
  file.days[day] = niches.map((n) => ({ term: n.term, category: n.category, rpmTier: n.rpmTier, scores: n.scores, total: n.total }));
  const keep = Object.keys(file.days).sort().slice(-KEEP_DAYS);
  const days = Object.fromEntries(keep.map((d) => [d, file.days[d]!]));
  const target = fileFor(format);
  try {
    await mkdir(path.dirname(target), { recursive: true });
    const temp = `${target}.${process.pid}.tmp`;
    await writeFile(temp, JSON.stringify({ days }));
    await rename(temp, target);
  } catch (error) {
    log.warn("couldn't keep the day's niche ranking", { format, day, error });
  }
}

/** The latest ranking from before today, to measure today's against. */
export async function previousDay(format: DiscoverFormat, now = new Date()): Promise<{ day: string; niches: DayNiche[] } | null> {
  const today = dayOf(now);
  const { days } = await read(format);
  const day = Object.keys(days)
    .filter((d) => d < today)
    .sort()
    .at(-1);
  return day ? { day, niches: days[day]! } : null;
}
