"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { OPEN_COMMAND_MENU } from "./command-menu";
import { ChevronDownIcon, LockIcon, SearchIcon, ZapIcon } from "./icons";
import { ACCOUNT, ADMIN, MAIN, isActive, isGroup, type NavItem } from "./nav-items";

export interface SidebarCredits {
  remaining: number;
  limit: number;
}

/** Whether a page is locked for this account, and the badge it carries: a Pro lock on Free, "Soon" for owner-only tools. */
export function navAccess(item: NavItem, freePlan: boolean, writerOpen: boolean): { locked: boolean; proLocked: boolean; badge?: string } {
  const proLocked = freePlan && (item.paid === true || item.ownerOnly === true);
  const locked = proLocked || (item.ownerOnly === true && !writerOpen);
  return { locked, proLocked, badge: proLocked ? "Pro" : locked ? "Soon" : item.badge };
}

/** What the credits row says on its right: the balance, or that there's no limit. */
export function creditsLabel(credits: SidebarCredits): { text: string; level: "ok" | "low" | "empty" } {
  if (credits.limit >= 1_000_000) return { text: "Unlimited", level: "ok" };
  const share = credits.limit === 0 ? 0 : credits.remaining / credits.limit;
  return { text: `${credits.remaining.toLocaleString("en-US")} left`, level: credits.remaining <= 0 ? "empty" : share <= 0.2 ? "low" : "ok" };
}

export function SidebarNav({
  isAdmin = false,
  isOwner = false,
  writerOpen = isOwner,
  freePlan = false,
  credits,
}: {
  isAdmin?: boolean;
  isOwner?: boolean;
  writerOpen?: boolean;
  /** On Free, every paid tool shows a Pro lock. */
  freePlan?: boolean;
  credits?: SidebarCredits;
}) {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);
  const [ink, setInk] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const main = isAdmin ? [...MAIN, ADMIN] : MAIN;
  const groups = main.filter(isGroup);
  // One group open at a time, so the menu always fits the window: the one holding
  // the page you're on, or Find on a page in none.
  const activeGroup = groups.find((group) => group.items.some((item) => isActive(pathname, item.href)))?.id ?? null;
  const [open, setOpen] = useState<string | null>(activeGroup ?? "find");
  // Moving into a folded group opens it, so the page you're on is always in view.
  const [openedFor, setOpenedFor] = useState(activeGroup);
  if (openedFor !== activeGroup) {
    setOpenedFor(activeGroup);
    if (activeGroup) setOpen(activeGroup);
  }
  const toggle = (id: string) => setOpen(open === id ? null : id);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const link = nav.querySelector<HTMLElement>('a.nav-link[aria-current="page"]');
      const group = link?.closest<HTMLElement>(".nav-group");
      // In a folded group the row is out of sight, so the tile hides with it.
      if (!link || (group && !group.hasAttribute("data-open"))) return setInk(null);
      const a = link.getBoundingClientRect();
      const b = nav.getBoundingClientRect();
      if (a.height === 0) return setInk(null);
      setInk({ x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height });
    };
    measure();
    // Groups animate their height, so follow the layout until it settles.
    const observer = new ResizeObserver(measure);
    nav.querySelectorAll(".nav-sub-clip, .nav-section").forEach((el) => observer.observe(el));
    nav.addEventListener("transitionend", measure);
    return () => {
      observer.disconnect();
      nav.removeEventListener("transitionend", measure);
    };
  }, [pathname, open]);

  const link = (item: NavItem, extra?: { value?: string; level?: string }) => {
    const active = isActive(pathname, item.href);
    const Icon = item.icon;
    // Locked items say so in their own colour: this is about access, not novelty.
    const { locked, proLocked, badge } = navAccess(item, freePlan, writerOpen);
    return (
      <Link key={item.href} href={item.href} className="nav-link" aria-current={active ? "page" : undefined}>
        <span className="nav-icon">
          <Icon size={17} />
        </span>
        <span className="nav-label">{item.label}</span>
        {extra?.value ? (
          <span className="nav-value" data-level={extra.level}>
            {extra.value}
          </span>
        ) : null}
        {badge ? (
          <span className="nav-badge" data-variant={locked ? "soon" : undefined} title={proLocked ? "On Pro and Expert" : locked ? "Coming soon" : undefined}>
            {locked ? <LockIcon size={10} /> : null}
            {badge}
          </span>
        ) : null}
      </Link>
    );
  };

  const credit = credits ? creditsLabel(credits) : null;

  return (
    <nav className="sidebar-nav" aria-label="Main" ref={navRef}>
      {/* The current page's tile: one element that glides to whichever page you move to (app/experience.css). */}
      {ink ? <span className="nav-ink" aria-hidden="true" style={{ transform: `translate(${ink.x}px, ${ink.y}px)`, width: ink.w, height: ink.h } as CSSProperties} /> : null}
      {/* Opens the command menu (components/command-menu.tsx), which also answers Ctrl+K anywhere. */}
      <button type="button" className="sidebar-search sidebar-search-button" onClick={() => window.dispatchEvent(new Event(OPEN_COMMAND_MENU))}>
        <SearchIcon size={15} />
        <span>Search or jump to…</span>
        <kbd>Ctrl K</kbd>
      </button>

      <>
          <div className="nav-section">
            {main.map((entry) => {
              if (!isGroup(entry)) return link(entry);
              const expanded = open === entry.id;
              const GroupIcon = entry.icon;
              return (
                <div key={entry.id} className="nav-group" data-open={expanded || undefined}>
                  <button type="button" className="nav-link nav-group-toggle" aria-expanded={expanded} aria-controls={`nav-group-${entry.id}`} onClick={() => toggle(entry.id)}>
                    <span className="nav-icon">
                      <GroupIcon size={17} />
                    </span>
                    <span className="nav-label">{entry.label}</span>
                    <span className="nav-chevron">
                      <ChevronDownIcon size={14} />
                    </span>
                  </button>
                  {/* Always rendered so it can fold open and shut; inert while shut, so its links can't be tabbed to. */}
                  <div className="nav-sub-clip" id={`nav-group-${entry.id}`} inert={!expanded}>
                    <div className="nav-sub-inner">
                      <div className="nav-sub">{entry.items.map((item) => link(item))}</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="nav-section nav-account">
            <div className="nav-section-title">Account</div>
            {freePlan ? link({ href: "/billing#plans", label: "Upgrade plan", icon: ZapIcon, badge: "Pro" }) : null}
            {ACCOUNT.map((item) => (item.href === "/billing" && credit ? link(item, { value: credit.text, level: credit.level }) : freePlan && item.href === "/billing" ? null : link(item)))}
          </div>
      </>
    </nav>
  );
}
