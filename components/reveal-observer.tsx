"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** The blocks that rise into view as you scroll down to them. */
const BLOCKS = [
  ".dash-panel",
  ".dash-stat",
  ".home-story",
  ".ch-card",
  ".ch-stats > div",
  ".intel-card",
  ".intel-glance-item",
  ".tc-list-card",
  ".tc-sum > div",
  ".channel-card",
  ".video-card",
  ".trend-grid > *",
  ".vv-works",
  ".proven-list > li",
  ".niche-idea-card",
  ".ca-tools li",
  ".ca-step",
  ".billing-plan",
  ".billing-pack",
  ".prefs-section",
  ".card",
].join(", ");

/** After the rise has played, the block goes back to its own hover motion. */
const SETTLE_MS = 1300;
const STEP_MS = 70;

/**
 * Anything below the fold waits out of sight (a little low, soft and faded)
 * and rises into place as it scrolls into view, a few at a time in a short
 * cascade. What's already on screen when the page opens keeps its own
 * entrance. Watches for sections that stream in later too. Styled in
 * app/experience.css; off with reduced motion.
 */
export function RevealObserver() {
  const pathname = usePathname();

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const main = document.querySelector<HTMLElement>(".app .main");
    if (!main) return;
    const timers = new Set<ReturnType<typeof setTimeout>>();

    const io = new IntersectionObserver(
      (entries) => {
        const entering = entries.filter((e) => e.isIntersecting).map((e) => e.target as HTMLElement);
        entering.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left);
        entering.forEach((el, i) => {
          io.unobserve(el);
          el.style.setProperty("--rv", String(Math.min(i, 8)));
          el.dataset.reveal = "in";
          const timer = setTimeout(() => {
            timers.delete(timer);
            delete el.dataset.reveal;
            el.style.removeProperty("--rv");
          }, SETTLE_MS + Math.min(i, 8) * STEP_MS);
          timers.add(timer);
        });
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.08 },
    );

    const scan = () => {
      const fold = window.innerHeight;
      for (const el of main.querySelectorAll<HTMLElement>(BLOCKS)) {
        if (el.dataset.reveal || el.dataset.revealSeen !== undefined) continue;
        el.dataset.revealSeen = "";
        // One rise per block: inside one that's already rising, stay put.
        if (el.parentElement?.closest("[data-reveal]")) continue;
        if (el.getBoundingClientRect().top < fold) continue;
        el.dataset.reveal = "out";
        io.observe(el);
      }
    };

    // Give the page's own entrance a frame to start, then mark what's below.
    let frame = requestAnimationFrame(scan);
    // Sections that stream in later get the same treatment.
    const mo = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(scan);
    });
    mo.observe(main, { childList: true, subtree: true });

    return () => {
      cancelAnimationFrame(frame);
      mo.disconnect();
      io.disconnect();
      timers.forEach(clearTimeout);
      for (const el of main.querySelectorAll<HTMLElement>("[data-reveal]")) delete el.dataset.reveal;
    };
  }, [pathname]);

  return null;
}
