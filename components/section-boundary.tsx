"use client";

import { Component, type ReactNode } from "react";

/**
 * Keeps one panel's failure to that panel. A streamed section that errors
 * (a slow query timing out under load, say) shows a quiet note in its place
 * instead of taking the whole page down with it.
 */
export class SectionBoundary extends Component<{ children: ReactNode; className?: string }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className={`dash-panel section-failed ${this.props.className ?? ""}`} role="status">
        <strong>This part didn&apos;t load</strong>
        <p>It took too long this time. Refresh the page to try again.</p>
      </section>
    );
  }
}
