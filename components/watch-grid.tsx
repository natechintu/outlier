"use client";

/* eslint-disable @next/next/no-img-element -- YouTube thumbnails are already CDN-optimized */
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ChevronRightIcon, ExternalIcon } from "@/components/icons";
import { CountUp } from "@/components/count-up";
import { explain, explainPerDay, explainScore } from "@/components/explain";
import { formatCompact, formatMultiplier, timeAgo } from "@/lib/format";

export interface WatchItem {
  id: string;
  title: string;
  channel: string;
  channelId: string;
  short: boolean;
  score: number | null;
  views: number;
  perDay: number | null;
  published: string;
  /** The thumbnail the grid shows, so the player can grow out of it. */
  thumb?: string | null;
  /** The channel's usual views, to explain the score. */
  typical?: number | null;
}

/** The one name the thumbnail and the player share while one grows into the other. */
const MORPH = "watch-frame";

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Runs `change` as a view transition where the browser has them, or straight away where it doesn't. */
function morph(change: () => void): Promise<void> | null {
  if (typeof document.startViewTransition !== "function" || calm()) {
    change();
    return null;
  }
  return document.startViewTransition(change).finished.catch(() => undefined);
}

/**
 * Wraps a grid of video cards so clicking a thumbnail plays the video right
 * here instead of leaving for YouTube, with the numbers beside it and arrows
 * to step through the rest of the grid. A ctrl/cmd click still opens YouTube.
 */
export function WatchGrid({ items, children, className = "video-grid" }: { items: WatchItem[]; children: ReactNode; className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<number | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const item = at === null ? null : items[at];

  /** The grid's thumbnail image for a video, if it's on screen. */
  const thumbFor = (id: string): HTMLElement | null => {
    const key = CSS.escape(id);
    const link = grid.current?.querySelector<HTMLAnchorElement>(`a.video-thumb[href*="v=${key}"], a[data-watch][href*="v=${key}"]`);
    const img = link?.querySelector<HTMLElement>("img") ?? null;
    if (!img) return null;
    const r = img.getBoundingClientRect();
    return r.bottom > 0 && r.top < window.innerHeight && r.width > 0 ? img : null;
  };

  const frame = () => dialog.current?.querySelector<HTMLElement>(".vv-watch-frame") ?? null;

  /** Opens the player, growing it out of the thumbnail that was clicked. */
  const open = (index: number) => {
    const from = thumbFor(items[index]!.id);
    if (from) from.style.viewTransitionName = MORPH;
    const done = morph(() => {
      if (from) from.style.viewTransitionName = "";
      flushSync(() => setAt(index));
      if (dialog.current && !dialog.current.open) dialog.current.showModal();
      const to = frame();
      if (to && from) to.style.viewTransitionName = MORPH;
    });
    void done?.then(() => {
      const to = frame();
      if (to) to.style.viewTransitionName = "";
    });
  };

  /** Closes the player, shrinking it back into the thumbnail of whatever is playing. */
  const close = () => {
    const box = dialog.current;
    if (!box?.open) return;
    const to = item ? thumbFor(item.id) : null;
    const from = frame();
    if (from && to) from.style.viewTransitionName = MORPH;
    const done = morph(() => {
      if (from) from.style.viewTransitionName = "";
      if (to && from) to.style.viewTransitionName = MORPH;
      flushSync(() => setAt(null));
      if (box.open) box.close();
    });
    void done?.then(() => {
      if (to) to.style.viewTransitionName = "";
    });
  };

  useEffect(() => {
    const box = dialog.current;
    if (!box) return;
    if (at !== null && !box.open) box.showModal();
    if (at === null && box.open) box.close();
  }, [at]);

  const onGridClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target as Element).closest<HTMLAnchorElement>("a.video-thumb, a[data-watch]");
    if (!link) return;
    const id = new URL(link.href).searchParams.get("v");
    const index = items.findIndex((i) => i.id === id);
    if (index < 0) return;
    event.preventDefault();
    open(index);
  };

  const step = (by: number) => setAt((current) => (current === null ? null : (current + by + items.length) % items.length));

  const onKey = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === "ArrowRight") step(1);
    else if (event.key === "ArrowLeft") step(-1);
  };

  return (
    <>
      <div className={className} onClick={onGridClick} ref={grid}>
        {children}
      </div>
      <dialog
        ref={dialog}
        className="vv-watch"
        aria-label={item ? `Watching ${item.title}` : "Watch video"}
        onClose={() => setAt(null)}
        onCancel={(event) => {
          // Esc: shrink back into the grid rather than vanishing.
          event.preventDefault();
          close();
        }}
        onKeyDown={onKey}
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        {item ? (
          <div className="vv-watch-body" data-short={item.short ? "" : undefined}>
            <div className="vv-watch-frame">
              {/* The thumbnail holds the frame until the player has loaded, so the grow-in lands on a picture, not black. */}
              <img className="vv-watch-poster" src={item.thumb ?? `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`} alt="" />
              <iframe
                key={item.id}
                src={`https://www.youtube-nocookie.com/embed/${item.id}?autoplay=1&rel=0&playsinline=1`}
                title={item.title}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                data-loaded={loaded === item.id ? "" : undefined}
                onLoad={() => setLoaded(item.id)}
              />
            </div>
            <aside className="vv-watch-info" key={item.id}>
              <div className="vv-watch-top">
                <span className="vv-watch-count">
                  {at! + 1} of {items.length}
                </span>
                <button type="button" className="vv-watch-close" onClick={close} aria-label="Close" autoFocus>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>
              {item.score !== null ? (
                <p className="vv-watch-score">
                  <strong {...explain(explainScore(item.views, item.typical ?? null, item.score))}>{formatMultiplier(item.score)}</strong>
                  <span>its channel&apos;s usual views</span>
                </p>
              ) : null}
              <h2>{item.title}</h2>
              <Link href={`/channels/${item.channelId}`} className="vv-watch-channel">
                {item.channel}
              </Link>
              <dl className="vv-watch-stats">
                <div>
                  <dt>Views</dt>
                  <dd>
                    <CountUp value={formatCompact(item.views)} />
                  </dd>
                </div>
                <div>
                  <dt>Per day</dt>
                  <dd {...explain(explainPerDay(item.views, item.published, item.perDay))}>
                    <CountUp value={formatCompact(item.perDay)} />
                  </dd>
                </div>
                <div>
                  <dt>Posted</dt>
                  <dd>{timeAgo(item.published)}</dd>
                </div>
              </dl>
              <a className="vv-watch-yt" href={`https://www.youtube.com/watch?v=${item.id}`} target="_blank" rel="noreferrer">
                Open on YouTube <ExternalIcon size={14} />
              </a>
              <div className="vv-watch-nav">
                <button type="button" onClick={() => step(-1)} aria-label="Previous video">
                  <ChevronRightIcon size={16} />
                </button>
                <button type="button" onClick={() => step(1)} aria-label="Next video">
                  <ChevronRightIcon size={16} />
                </button>
                <span className="vv-watch-hint">
                  <kbd>←</kbd> <kbd>→</kbd> to move · <kbd>Esc</kbd> to close
                </span>
              </div>
            </aside>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
