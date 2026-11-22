"use client";

import { useEffect } from "react";

/** Surfaces that catch the faint cursor light and lean toward it (styled in app/motion.css and app/experience.css). */
const LIT = ".video-card, .channel-card, .dash-panel, .card, .niche-idea-card, .sw-idea, .dash-shortcut, .ca-tools li, .billing-plan, .billing-pack";

/** Buttons that drift a few pixels toward the cursor, as if pulled by it. */
const MAGNET = 'button[type="submit"]:not(.icon-button):not(:disabled), .button-brand, .sw-tour-next, .vv-watch-yt';
/** How far a magnetic button travels at most, in pixels. */
const PULL_X = 5;
const PULL_Y = 3;

/**
 * One listener for the whole app, once a frame at most:
 * - marks the card under the pointer with `data-lit` and keeps `--mx`/`--my`
 *   (the pointer in pixels) and `--px`/`--py` (0 to 1 across it) current, for
 *   the cursor light, the tilt and the thumbnail parallax
 * - pulls magnetic buttons toward the cursor with `--mgx`/`--mgy`
 * Skipped on touch screens and with reduced motion.
 */
export function PointerLight() {
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let lit: HTMLElement | null = null;
    let magnet: HTMLElement | null = null;
    let frame = 0;
    let x = 0;
    let y = 0;

    const release = (el: HTMLElement | null, ...props: string[]) => props.forEach((p) => el?.style.removeProperty(p));

    const paint = () => {
      frame = 0;
      if (lit) {
        const box = lit.getBoundingClientRect();
        lit.style.setProperty("--mx", `${Math.round(x - box.left)}px`);
        lit.style.setProperty("--my", `${Math.round(y - box.top)}px`);
        lit.style.setProperty("--px", ((x - box.left) / box.width).toFixed(3));
        lit.style.setProperty("--py", ((y - box.top) / box.height).toFixed(3));
      }
      if (magnet) {
        const box = magnet.getBoundingClientRect();
        const dx = Math.max(-1, Math.min(1, (x - (box.left + box.width / 2)) / (box.width / 2)));
        const dy = Math.max(-1, Math.min(1, (y - (box.top + box.height / 2)) / (box.height / 2)));
        magnet.style.setProperty("--mgx", `${(dx * PULL_X).toFixed(2)}px`);
        magnet.style.setProperty("--mgy", `${(dy * PULL_Y).toFixed(2)}px`);
      }
    };

    const onMove = (event: PointerEvent) => {
      x = event.clientX;
      y = event.clientY;
      const el = event.target instanceof Element ? event.target : null;
      const card = el?.closest<HTMLElement>(LIT) ?? null;
      if (card !== lit) {
        lit?.removeAttribute("data-lit");
        // Let the card it just left level out again.
        release(lit, "--px", "--py");
        lit = card;
        lit?.setAttribute("data-lit", "");
      }
      const pull = el?.closest<HTMLElement>(MAGNET) ?? null;
      if (pull !== magnet) {
        release(magnet, "--mgx", "--mgy");
        magnet = pull;
      }
      if ((lit || magnet) && !frame) frame = requestAnimationFrame(paint);
    };

    const onLeave = () => {
      lit?.removeAttribute("data-lit");
      release(lit, "--px", "--py");
      release(magnet, "--mgx", "--mgy");
      lit = null;
      magnet = null;
    };

    document.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      document.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      if (frame) cancelAnimationFrame(frame);
      lit?.removeAttribute("data-lit");
      release(magnet, "--mgx", "--mgy");
    };
  }, []);

  return null;
}
