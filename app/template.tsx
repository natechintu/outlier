import { ViewTransition, type ReactNode } from "react";

/**
 * A template mounts fresh on every page change (a layout doesn't), so this is
 * where a page can leave and the next one arrive: the old page lifts away and
 * the new one settles in (app/experience.css). Filter and search changes on
 * the same page don't remount it, so they stay instant.
 */
export default function Template({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter="page-enter" exit="page-exit" default="none">
      {children}
    </ViewTransition>
  );
}
