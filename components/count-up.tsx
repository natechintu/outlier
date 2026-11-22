"use client";

import { useEffect, useRef, type CSSProperties } from "react";

const DIGIT = /^\d$/;
/** Each reel holds 0-9 twice, so every digit spins at least one full turn before it lands. */
const STRIP = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * An already formatted number ("12.4K", "3.1×", "1,204", "+49K") that rolls
 * into place like an odometer the first time it scrolls into view: every
 * digit is a reel that spins and lands, left to right, while the separators
 * and suffix stay put. Screen readers get the plain value. Text with no
 * digits ("Unlimited", "—") just appears. Styled in app/experience.css.
 */
export function CountUp({ value, className }: { value: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const chars = [...value];
  const digits = chars.filter((c) => DIGIT.test(c)).length;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    delete el.dataset.counted;
    if (digits === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.dataset.counted = "";
      el.dataset.still = "";
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          el.dataset.counted = "";
        }
      },
      { threshold: 0.3 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [value, digits]);

  const classes = className ? `count-up ${className}` : "count-up";
  if (digits === 0) {
    return (
      <span ref={ref} className={classes}>
        {value}
      </span>
    );
  }

  let reel = 0;
  return (
    <span ref={ref} className={classes}>
      <span className="sr-only">{value}</span>
      <span className="odo" aria-hidden="true">
        {chars.map((c, i) =>
          DIGIT.test(c) ? (
            <span key={i} className="odo-reel" style={{ "--d": Number(c), "--r": reel++, "--of": digits } as CSSProperties}>
              <span className="odo-strip">
                {STRIP.map((n, k) => (
                  <span key={k}>{n}</span>
                ))}
              </span>
            </span>
          ) : (
            <span key={i} className="odo-char">
              {c}
            </span>
          ),
        )}
      </span>
    </span>
  );
}
