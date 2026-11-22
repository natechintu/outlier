"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { tourFor, type Tour, type TourStep } from "./tours";

/** Other parts of the app can replay the current page's tour (the command menu does). */
export const OPEN_PAGE_TOUR = "outlier:page-tour";
const SEEN_KEY = "outlier.tours-seen";
/** Let the page settle in (and any popup open first) before starting. */
const START_AFTER_MS = 1400;
const PAD = 10;
const SCROLL_SETTLE_MS = [0, 250, 500, 800, 1200];

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

function seen(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function markSeen(id: string) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...new Set([...seen(), id])]));
  } catch {
    // Blocked storage: the tour may show again next time, nothing worse.
  }
}

/** The steps whose part of the page is actually there (an empty account has fewer). */
function present(steps: TourStep[]): TourStep[] {
  return steps.filter((step) => {
    if (!step.target) return true;
    const el = document.querySelector(step.target);
    return el !== null && el.getBoundingClientRect().height > 0;
  });
}

/** Something else is up on screen (a popup or menu), or the page is still streaming in, so a tour would be talking over it. */
const busy = () => document.querySelector("dialog[open], .whats-new-backdrop, .sw-tour, .dash-skeleton, .home-story-skeleton, .skeleton-card, .sk-row") !== null;

/**
 * A short guided walk through a page the first time someone opens it: it
 * scrolls to each part, spotlights it and says what it's for. Shown once per
 * page per browser; Ctrl K → "Show this page's tour" plays it again.
 */
export function PageTour() {
  const tour = tourFor(usePathname());
  // Keyed by the tour, so moving to another page starts from a clean slate.
  return tour ? <TourRunner key={tour.id} tour={tour} /> : null;
}

function TourRunner({ tour }: { tour: Tour }) {
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);

  // Start on a first visit, once the page has settled and nothing else is showing.
  useEffect(() => {
    const start = (force: boolean) => {
      if (!force && (document.hidden || busy())) return false;
      const list = present(tour.steps);
      if (list.length < 2) return true;
      markSeen(tour.id);
      setIndex(0);
      setSteps(list);
      return true;
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (!seen().includes(tour.id)) {
      let tries = 0;
      const attempt = () => {
        if (start(false) || ++tries > 10) return;
        timer = setTimeout(attempt, 2000);
      };
      timer = setTimeout(attempt, START_AFTER_MS);
    }
    const replay = () => start(true);
    window.addEventListener(OPEN_PAGE_TOUR, replay);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(OPEN_PAGE_TOUR, replay);
    };
  }, [tour]);

  const step = steps?.[index] ?? null;
  const target = step?.target;

  // Scroll the part into view, then keep the spotlight on it while the page moves.
  useEffect(() => {
    if (!steps) return;
    const el = target ? document.querySelector(target) : null;
    const measure = () => {
      if (!el) return setBox(null);
      const r = el.getBoundingClientRect();
      setBox({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: Math.min(r.height + PAD * 2, window.innerHeight * 0.7) });
    };
    const timers = SCROLL_SETTLE_MS.map((ms) => setTimeout(measure, ms));
    if (el) {
      const r = el.getBoundingClientRect();
      const block = r.height > window.innerHeight * 0.55 ? "start" : "center";
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      // Clear of the sticky top bar.
      (el as HTMLElement).style.scrollMarginTop = "88px";
      el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block });
    }
    document.addEventListener("scroll", measure, { passive: true, capture: true });
    window.addEventListener("resize", measure);
    return () => {
      timers.forEach(clearTimeout);
      document.removeEventListener("scroll", measure, { capture: true });
      window.removeEventListener("resize", measure);
    };
  }, [steps, target]);

  useEffect(() => {
    if (!steps) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSteps(null);
      if (e.key === "ArrowRight") setIndex((i) => Math.min(i + 1, steps.length - 1));
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(i - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [steps]);

  if (!steps || !step) return null;
  const last = index === steps.length - 1;

  // Below the spotlight if there's room, otherwise above it, otherwise at the bottom.
  const cardStyle: CSSProperties = {};
  if (box && target) {
    const below = box.top + box.height + 14;
    const spaceBelow = window.innerHeight - below;
    if (spaceBelow > 200) {
      cardStyle.top = below;
    } else if (box.top > 220) {
      cardStyle.bottom = window.innerHeight - box.top + 14;
    } else {
      cardStyle.bottom = 24;
    }
    cardStyle.left = Math.min(Math.max(box.left, 16), window.innerWidth - 16 - Math.min(400, window.innerWidth - 32));
  }

  return createPortal(
    <div className="sw-tour pt-tour" role="dialog" aria-modal="true" aria-labelledby="pt-tour-title">
      {box && target ? (
        <div className="sw-tour-spot" style={{ top: box.top, left: box.left, width: box.width, height: box.height }} aria-hidden="true" />
      ) : (
        <div className="sw-tour-dim" aria-hidden="true" />
      )}
      <div className="sw-tour-card" data-centered={box && target ? undefined : ""} style={cardStyle} key={index} tabIndex={-1} autoFocus>
        <span className="sw-tour-count">
          {index + 1} of {steps.length}
        </span>
        <h2 id="pt-tour-title">{step.title}</h2>
        <div className="sw-tour-body">
          <p>{step.body}</p>
        </div>
        <div className="sw-tour-dots" aria-hidden="true">
          {steps.map((_, i) => (
            <span key={i} data-on={i === index ? "" : undefined} />
          ))}
        </div>
        <div className="sw-tour-actions">
          <button type="button" className="sw-tour-quiet" onClick={() => setSteps(null)}>
            Skip
          </button>
          <span className="sw-tour-nav">
            {index > 0 ? (
              <button type="button" className="button-ghost button-small" onClick={() => setIndex(index - 1)}>
                Back
              </button>
            ) : null}
            <button type="button" className="sw-tour-next" onClick={() => (last ? setSteps(null) : setIndex(index + 1))}>
              {last ? "Got it" : index === 0 ? "Show me" : "Next"}
            </button>
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
