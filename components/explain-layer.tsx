"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Explanation } from "./explain";

const SHOW_AFTER_MS = 140;
const HIDE_AFTER_MS = 160;
const GAP = 10;
const WIDTH = 288;

interface Place {
  left: number;
  top: number;
  /** Where on the card the arrow sits, so it points at the number. */
  arrow: number;
  below: boolean;
}

/**
 * One card for the whole app that explains whatever number is under the
 * cursor or keyboard focus: any element carrying `data-xp` (see explain.ts).
 * Moving from one number to the next glides the card across instead of
 * closing and reopening it. Mouse and keyboard only; touch keeps the plain view.
 */
export function ExplainLayer() {
  const [shown, setShown] = useState<{ e: Explanation; place: Place; key: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const timers = useRef<{ show?: ReturnType<typeof setTimeout>; hide?: ReturnType<typeof setTimeout> }>({});
  const current = useRef<Element | null>(null);
  const count = useRef(0);

  useEffect(() => {
    const pending = timers.current;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

    const place = (target: Element): Place => {
      const r = target.getBoundingClientRect();
      const width = Math.min(WIDTH, window.innerWidth - 24);
      const left = Math.min(Math.max(r.left + r.width / 2 - width / 2, 12), window.innerWidth - width - 12);
      const below = r.top < 200;
      return { left, top: below ? r.bottom + GAP : r.top - GAP, arrow: Math.min(Math.max(r.left + r.width / 2 - left, 18), width - 18), below };
    };

    const open = (target: Element) => {
      clearTimeout(timers.current.hide);
      clearTimeout(timers.current.show);
      if (current.current === target) return;
      const raw = target.getAttribute("data-xp");
      if (!raw) return;
      let e: Explanation;
      try {
        e = JSON.parse(raw) as Explanation;
      } catch {
        return;
      }
      const go = () => {
        current.current = target;
        count.current += 1;
        setShown((was) => ({ e, place: place(target), key: was ? was.key : count.current }));
      };
      // Already showing one: glide straight over. Otherwise wait a beat so passing over doesn't flash it.
      if (current.current) go();
      else timers.current.show = setTimeout(go, SHOW_AFTER_MS);
    };

    const close = (now = false) => {
      clearTimeout(timers.current.show);
      clearTimeout(timers.current.hide);
      const done = () => {
        current.current = null;
        setShown(null);
      };
      if (now) done();
      else timers.current.hide = setTimeout(done, HIDE_AFTER_MS);
    };

    const onOver = (event: PointerEvent) => {
      if (!fine || event.pointerType !== "mouse") return;
      const target = event.target instanceof Element ? event.target.closest("[data-xp]") : null;
      if (target) open(target);
      else if (card.current?.contains(event.target as Node)) clearTimeout(timers.current.hide);
      else if (current.current) close();
    };
    const onFocus = (event: FocusEvent) => {
      const target = event.target instanceof Element ? event.target.closest("[data-xp]") : null;
      if (target && target.matches(":focus-visible")) open(target);
      else if (current.current) close(true);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && current.current) close(true);
    };
    const onScroll = () => {
      if (current.current) close(true);
    };

    document.addEventListener("pointerover", onOver, { passive: true });
    document.addEventListener("focusin", onFocus);
    document.addEventListener("keydown", onKey);
    document.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("blur", onScroll);
    return () => {
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("blur", onScroll);
      clearTimeout(pending.show);
      clearTimeout(pending.hide);
    };
  }, []);

  // A popover sits in the top layer, so the card shows above open dialogs (the video player) too.
  useLayoutEffect(() => {
    const el = card.current;
    if (el && shown && typeof el.showPopover === "function" && !el.matches(":popover-open")) el.showPopover();
  }, [shown]);

  if (!shown) return null;
  const { e, place } = shown;
  return createPortal(
    <div
      ref={card}
      className="xp-card"
      role="tooltip"
      popover="manual"
      key={shown.key}
      data-below={place.below ? "" : undefined}
      style={{ left: place.left, top: place.top, width: Math.min(WIDTH, typeof window === "undefined" ? WIDTH : window.innerWidth - 24), "--arrow": `${place.arrow}px` } as React.CSSProperties}
    >
      <div className="xp-inner" key={e.title + (e.result?.[1] ?? "")}>
        <span className="xp-title">{e.title}</span>
        {e.rows?.length ? (
          <dl className="xp-rows">
            {e.rows.map(([label, value], i) => (
              <div key={i} style={{ "--i": i } as React.CSSProperties}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {e.result ? (
          <div className="xp-result" data-signal={e.signal ? "" : undefined}>
            <span>{e.result[0]}</span>
            <strong>{e.result[1]}</strong>
          </div>
        ) : null}
        {e.note ? <p className="xp-note">{e.note}</p> : null}
      </div>
    </div>,
    document.body,
  );
}
