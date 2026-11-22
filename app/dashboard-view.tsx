import Link from "next/link";
import { Suspense, ViewTransition, type ReactNode } from "react";
import { SectionBoundary } from "@/components/section-boundary";
import { accountIdentity } from "@/lib/account/identity";
import type { CurrentUser } from "@/lib/auth/session";
import { timeAgo } from "@/lib/format";
import { readSavedNiches } from "@/lib/niches/saved";
import { getServices } from "@/lib/services";
import {
  CompetitorWatchSection,
  CreditsPill,
  DashboardStory,
  DashboardStorySkeleton,
  HeatingUpSection,
  NichePulseSection,
  PanelSkeleton,
  RecentActivitySection,
  ResearchShortcuts,
  SavedNichesSection,
  TrackedSection,
  YourChannelSection,
  YourChannelSkeleton,
} from "./dashboard/sections";

/**
 * A section that streams in: its skeleton slips away and the real thing rises
 * into its place (app/experience.css), instead of one swapping for the other.
 */
function Reveal({ fallback, children, span = "home-span-12" }: { fallback: ReactNode; children: ReactNode; span?: string }) {
  return (
    <SectionBoundary className={span}>
    <Suspense
      fallback={
        <ViewTransition exit="sk-out" default="none">
          {fallback}
        </ViewTransition>
      }
    >
      <ViewTransition enter="sk-in" default="none">
        {children}
      </ViewTransition>
    </Suspense>
    </SectionBoundary>
  );
}

/** Signed-in home: the day's numbers for your channel and niches. Callers must check access first. Uses stored data only (no YouTube quota). */
export async function DashboardView({ current }: { current: CurrentUser }) {
  const services = getServices();
  const userId = current.user.id;
  const [preferences, lastVisitAt] = await Promise.all([services.onboarding.getPreferences(userId), (current.isTestSession ? Promise.resolve(null) : services.dashboard.registerVisit(userId))]);
  const niches = preferences?.niches ?? [];
  const ownChannel = preferences?.channel ?? null;
  // Their channel's name when they've added one (the same identity the sidebar shows).
  const { name } = await accountIdentity(userId, current.email, (current.user.user_metadata?.full_name as string | undefined) ?? null);

  return (
    <div className="dash home">
      <header className="dash-hero home-hero">
        <div className="dash-hero-text">
          <h1>Welcome back, {name}</h1>
          <p>{lastVisitAt ? `Here's what moved since you were last here ${timeAgo(lastVisitAt)}.` : "Here's how your channel and your niches are doing."}</p>
        </div>
        <div className="home-hero-side">
          <Reveal fallback={<span className="home-credits sk-block" aria-hidden="true" />} span="home-credits">
            <CreditsPill userId={userId} lastVisitAt={lastVisitAt} />
          </Reveal>
          <Link href="/settings/preferences" className="button-ghost button-small">
            Tune your niches
          </Link>
        </div>
      </header>

      <div className="home-grid">
        <Reveal fallback={<DashboardStorySkeleton />}>
          <DashboardStory
            userId={userId}
            ownChannel={ownChannel}
            niches={niches}
            competitors={preferences?.competitors ?? []}
            lastVisitAt={lastVisitAt}
          />
        </Reveal>

        <Reveal fallback={<YourChannelSkeleton />}>
          <YourChannelSection userId={userId} ownChannel={ownChannel} />
        </Reveal>

        <Reveal
          fallback={
            <>
              <PanelSkeleton className="home-span-8" rows={5} />
              <PanelSkeleton className="home-span-4" rows={5} />
            </>
          }
        >
          <NichePulseSection niches={niches} lastVisitAt={lastVisitAt} />
        </Reveal>

        <Reveal fallback={<PanelSkeleton className="home-span-7" rows={5} />} span="home-span-7">
          <CompetitorWatchSection userId={userId} ownChannel={ownChannel} competitors={preferences?.competitors ?? []} />
        </Reveal>
        <Reveal fallback={<PanelSkeleton className="home-span-5" rows={5} />} span="home-span-5">
          <HeatingUpSection niches={niches} lastVisitAt={lastVisitAt} />
        </Reveal>

        <Reveal fallback={null}>
          <SavedNichesSection saved={readSavedNiches(current.user.user_metadata)} />
        </Reveal>

        <Reveal fallback={<PanelSkeleton className="home-span-4" rows={4} />} span="home-span-4">
          <TrackedSection userId={userId} ownChannel={ownChannel} />
        </Reveal>
        <Reveal fallback={<PanelSkeleton className="home-span-4" rows={4} />} span="home-span-4">
          <RecentActivitySection userId={userId} lastVisitAt={lastVisitAt} />
        </Reveal>
        <ResearchShortcuts isOwner={current.isOwner} />
      </div>
    </div>
  );
}
