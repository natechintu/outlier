"use client";

/* eslint-disable @next/next/no-img-element -- YouTube avatars are already CDN-optimized */
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { formatCompact } from "@/lib/format";
import { parseVideoId } from "@/lib/youtube/parse";
import { commandData, type CommandData } from "./command-data";
import { ChartIcon, CompassIcon, ClockIcon, LockIcon, PlayCircleIcon, SearchIcon, UsersIcon } from "./icons";
import { ACCOUNT, ADMIN, MAIN, isGroup, type NavItem } from "./nav-items";
import { OPEN_PAGE_TOUR } from "./page-tour";
import { navAccess } from "./sidebar-nav";
import { tourFor } from "./tours";

type IconType = ComponentType<{ size?: number }>;

interface Command {
  id: string;
  group: "Do" | "Recent" | "Pages" | "Your channels" | "Saved niches";
  label: string;
  hint?: string;
  href: string;
  icon?: IconType;
  image?: string | null;
  locked?: boolean;
  /** Extra words it answers to besides its label. */
  keywords?: string;
  /** Does something on this page instead of going somewhere. */
  run?: () => void;
}

/** Other parts of the app open the menu by sending this event (the sidebar's search box does). */
export const OPEN_COMMAND_MENU = "outlier:command-menu";
const RECENT_KEY = "outlier.recent-pages";
const RECENT_MAX = 4;

function readRecent(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function rememberPage(path: string) {
  try {
    const next = [path, ...readRecent().filter((p) => p !== path)].slice(0, 8);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Private window or blocked storage: no recents, nothing else changes.
  }
}

/**
 * How well `query` matches `text`: every character in order, with bonuses for
 * matching at the start of a word and in a run. Null when it doesn't match.
 * Also returns which characters matched, to draw them brighter.
 */
function fuzzy(query: string, text: string): { score: number; hits: Set<number> } | null {
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  if (!q) return { score: 0, hits: new Set() };
  const direct = t.indexOf(q);
  if (direct >= 0) {
    const hits = new Set(Array.from({ length: q.length }, (_, i) => direct + i));
    return { score: 100 - direct + (direct === 0 || t[direct - 1] === " " ? 40 : 0), hits };
  }
  const hits = new Set<number>();
  let score = 0;
  let from = 0;
  let last = -2;
  for (const ch of q) {
    if (ch === " ") continue;
    const at = t.indexOf(ch, from);
    if (at < 0) return null;
    hits.add(at);
    score += at === last + 1 ? 6 : at === 0 || t[at - 1] === " " ? 8 : 1;
    last = at;
    from = at + 1;
  }
  return { score, hits };
}

function Highlight({ text, hits }: { text: string; hits: Set<number> }) {
  if (hits.size === 0) return <>{text}</>;
  return (
    <>
      {[...text].map((ch, i) =>
        hits.has(i) ? (
          <mark key={i} className="cmd-hit">
            {ch}
          </mark>
        ) : (
          <span key={i}>{ch}</span>
        ),
      )}
    </>
  );
}

const looksLikeChannel = (raw: string) => /^@[\w.-]{2,}$/.test(raw) || /youtube\.com\/(@|channel\/|c\/|user\/)/i.test(raw);

/**
 * Ctrl+K (or Cmd+K) from anywhere: jump to any page, a tracked channel or a
 * saved niche, or act on what you type: paste a video to analyze it, a
 * channel to find ones like it, or a topic to search channels or research
 * the niche. Arrow keys move, Enter goes, Esc closes.
 */
export function CommandMenu({ isAdmin, freePlan, writerOpen }: { isAdmin: boolean; freePlan: boolean; writerOpen: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [data, setData] = useState<CommandData | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [ink, setInk] = useState<{ top: number; height: number } | null>(null);
  const loading = useRef(false);

  // Remember where you've been, for "Recent".
  useEffect(() => {
    rememberPage(pathname);
  }, [pathname]);

  const show = useCallback(() => {
    setQuery("");
    setActive(0);
    setRecent(readRecent());
    setOpen(true);
    if (!loading.current) {
      loading.current = true;
      commandData()
        .then(setData)
        .catch(() => setData({ channels: [], niches: [] }))
        .finally(() => {
          // Fetch again next time it opens, so a newly tracked channel shows up.
          loading.current = false;
        });
    }
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (dialog.current?.open) dialog.current.close();
        else show();
      }
    };
    const onOpen = () => show();
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_COMMAND_MENU, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_COMMAND_MENU, onOpen);
    };
  }, [show]);

  useEffect(() => {
    const box = dialog.current;
    if (!box) return;
    if (open && !box.open) {
      box.showModal();
      input.current?.focus();
    }
    if (!open && box.open) box.close();
  }, [open]);

  const pages = useMemo<Command[]>(() => {
    const main = isAdmin ? [...MAIN, ADMIN] : MAIN;
    const items: { item: NavItem; group?: string }[] = [
      ...main.flatMap((entry) => (isGroup(entry) ? entry.items.map((item) => ({ item, group: entry.label })) : [{ item: entry }])),
      ...ACCOUNT.map((item) => ({ item, group: "Account" })),
    ];
    return items.map(({ item, group }) => ({
      id: `page:${item.href}`,
      group: "Pages",
      label: item.label,
      hint: group,
      href: item.href,
      icon: item.icon,
      locked: navAccess(item, freePlan, writerOpen).locked,
    }));
  }, [isAdmin, freePlan, writerOpen]);

  const results = useMemo(() => {
    const raw = query.trim();
    const actions: Command[] = [];
    if (raw) {
      let videoId: string | null = null;
      try {
        videoId = parseVideoId(raw);
      } catch {
        videoId = null;
      }
      if (videoId) {
        actions.push({ id: "do:analyze", group: "Do", label: "Analyze this video", hint: "Analyze Video", href: `/analyze?v=${videoId}`, icon: ChartIcon });
      } else if (looksLikeChannel(raw)) {
        actions.push({ id: "do:similar", group: "Do", label: `Find channels like ${raw}`, hint: "Shorts Channels", href: `/research/shorts-channels?q=${encodeURIComponent(raw)}`, icon: UsersIcon });
      } else if (raw.length >= 2) {
        actions.push(
          { id: "do:search", group: "Do", label: `Search Shorts channels for “${raw}”`, hint: "Shorts Channels", href: `/research/shorts-channels?q=${encodeURIComponent(raw)}`, icon: SearchIcon },
          { id: "do:niche", group: "Do", label: `Research the “${raw}” niche`, hint: "Niche Finder", href: `/research/niche-finder?topic=${encodeURIComponent(raw)}`, icon: CompassIcon },
        );
      }
    }

    const channels: Command[] = (data?.channels ?? []).map((c) => ({
      id: `channel:${c.id}`,
      group: "Your channels",
      label: c.title,
      hint: c.subscribers !== null ? `${formatCompact(c.subscribers)} subs` : (c.handle ?? undefined),
      href: `/channels/${c.id}`,
      image: c.thumbnail,
      keywords: c.handle ?? undefined,
    }));
    const niches: Command[] = (data?.niches ?? []).map((topic) => ({
      id: `niche:${topic}`,
      group: "Saved niches",
      label: topic,
      hint: "Niche Finder",
      href: `/research/niche-finder?topic=${encodeURIComponent(topic)}`,
      icon: CompassIcon,
    }));

    const tour: Command[] = tourFor(pathname)
      ? [{ id: "do:tour", group: "Do", label: "Show this page's tour", hint: "Help", href: pathname, icon: PlayCircleIcon, keywords: "help guide how tour explain", run: () => window.dispatchEvent(new Event(OPEN_PAGE_TOUR)) }]
      : [];

    if (!raw) {
      const recents = recent
        .filter((path) => path !== pathname)
        .flatMap((path): Command[] => {
          const page = pages.find((p) => p.href === path);
          if (page) return [{ ...page, id: `recent:${path}`, group: "Recent" as const, icon: ClockIcon }];
          const channel = channels.find((c) => c.href === path);
          return channel ? [{ ...channel, id: `recent:${path}`, group: "Recent" as const }] : [];
        })
        .slice(0, RECENT_MAX);
      return [...recents, ...tour, ...pages, ...channels.slice(0, 6), ...niches.slice(0, 4)].map((command) => ({ command, hits: new Set<number>() }));
    }

    const ranked = [...pages, ...channels, ...niches, ...tour]
      .flatMap((command) => {
        const byLabel = fuzzy(raw, command.label);
        const byKeyword = command.keywords ? fuzzy(raw, command.keywords) : null;
        const best = byLabel ?? (byKeyword ? { score: byKeyword.score - 5, hits: new Set<number>() } : null);
        return best ? [{ command, hits: best.hits, score: best.score }] : [];
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 12);
    // One heading per group: groups in the order of their best match, best first inside each.
    const order = [...new Set(ranked.map((r) => r.command.group))];
    const grouped = order.flatMap((group) => ranked.filter((r) => r.command.group === group));
    const doing = actions.map((command) => ({ command, hits: new Set<number>() }));
    // A page or channel whose name starts with what you typed is almost certainly where you're going.
    const sure = (ranked[0]?.score ?? 0) >= 100;
    return sure ? [...grouped, ...doing] : [...doing, ...grouped];
  }, [query, data, recent, pathname, pages]);

  // Keep the highlight in range as results change.
  const at = Math.min(active, Math.max(results.length - 1, 0));

  // Glide the highlight to the active row, and keep that row in view.
  useLayoutEffect(() => {
    const row = list.current?.querySelector<HTMLElement>(`[data-index="${at}"]`);
    if (!row) return setInk(null);
    setInk({ top: row.offsetTop, height: row.offsetHeight });
    row.scrollIntoView({ block: "nearest" });
  }, [at, results, open]);

  const go = (command: Command | undefined) => {
    if (!command) return;
    setOpen(false);
    if (command.run) {
      // After the menu has closed, so the tour isn't waiting on an open dialog.
      setTimeout(command.run, 60);
      return;
    }
    router.push(command.href);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((at + 1) % Math.max(results.length, 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((at - 1 + results.length) % Math.max(results.length, 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      go(results[at]?.command);
    }
  };

  let lastGroup = "";
  let index = 0;
  const rows: ReactNode[] = [];
  for (const { command, hits } of results) {
    if (command.group !== lastGroup) {
      lastGroup = command.group;
      rows.push(
        <div key={`g:${command.group}`} className="cmd-group">
          {command.group}
        </div>,
      );
    }
    const i = index++;
    const Icon = command.icon;
    rows.push(
      <button
        key={command.id}
        type="button"
        role="option"
        aria-selected={i === at}
        data-index={i}
        className="cmd-row"
        style={{ "--i": Math.min(i, 14) } as CSSProperties}
        onPointerMove={() => i !== at && setActive(i)}
        onClick={() => go(command)}
      >
        <span className="cmd-icon">{command.image ? <img src={command.image} alt="" /> : Icon ? <Icon size={15} /> : null}</span>
        <span className="cmd-label">
          <Highlight text={command.label} hits={hits} />
        </span>
        {command.locked ? (
          <span className="cmd-lock">
            <LockIcon size={11} />
          </span>
        ) : null}
        {command.hint ? <span className="cmd-hint">{command.hint}</span> : null}
        <kbd className="cmd-enter" aria-hidden="true">
          ↵
        </kbd>
      </button>,
    );
  }

  return (
    <dialog
      ref={dialog}
      className="cmd-menu"
      aria-label="Search and jump"
      onClose={() => setOpen(false)}
      onClick={(event) => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
    >
      {open ? (
        <div className="cmd-panel" onKeyDown={onKeyDown}>
          <label className="cmd-search">
            <SearchIcon size={17} />
            <input
              ref={input}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              placeholder="Search pages and channels, or paste a YouTube link"
              aria-label="Search pages and channels, or paste a YouTube link"
              aria-controls="cmd-results"
              autoComplete="off"
              spellCheck={false}
            />
            <kbd>Esc</kbd>
          </label>
          <div className="cmd-results" id="cmd-results" role="listbox" ref={list}>
            {ink ? <span className="cmd-ink" style={{ transform: `translateY(${ink.top}px)`, height: ink.height }} aria-hidden="true" /> : null}
            {rows.length > 0 ? rows : <p className="cmd-empty">Nothing matches “{query.trim()}”.</p>}
          </div>
          <footer className="cmd-foot">
            <span>
              <kbd>↑</kbd>
              <kbd>↓</kbd> to move
            </span>
            <span>
              <kbd>↵</kbd> to open
            </span>
            <span className="cmd-foot-tip">Tip: paste a video or channel link</span>
          </footer>
        </div>
      ) : null}
    </dialog>
  );
}
