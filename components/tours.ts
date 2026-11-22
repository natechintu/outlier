/**
 * The short tour each page gives on someone's first visit
 * (components/page-tour.tsx). A step with a `target` spotlights that part of
 * the page and is skipped when the part isn't there (an empty account, a
 * locked page); a step without one is a centered card. Keep each to a few
 * steps: what the page is for, where to start, what the numbers mean.
 */
export interface TourStep {
  target?: string;
  title: string;
  body: string;
}

export interface Tour {
  /** Stored once seen; bump it to show a page's tour again after a big change. */
  id: string;
  /** Which pages it runs on. */
  matches: (pathname: string) => boolean;
  steps: TourStep[];
}

const HOVER_TIP = "Hover any number with a dotted underline to see how it's worked out.";

export const TOURS: Tour[] = [
  {
    id: "dashboard-1",
    matches: (p) => p === "/",
    steps: [
      { title: "Your home base", body: "Each morning this page shows what changed for your channel, your niches and your competitors since you last looked." },
      { target: ".home-story", title: "The short version", body: "A few sentences on what moved. The highlighted numbers are the ones worth looking at." },
      { target: ".home-channel", title: "Your channel", body: `Subscribers, views this week and your latest upload. ${HOVER_TIP}` },
      { target: ".home-chart", title: "Every upload against your usual", body: "Bars above the dashed line beat your typical views. The tallest one is flagged with how many times your usual it got." },
      { target: ".dash-pulse", title: "What's moving in your niches", body: "Shorts picking up the most views per hour right now, in the niches you chose." },
      { title: "Get anywhere fast", body: "Press Ctrl K on any page to jump to a page or one of your channels, or paste a YouTube link to analyze it." },
    ],
  },
  {
    id: "viral-1",
    matches: (p) => p === "/viral",
    steps: [
      { title: "Viral Videos", body: "Videos getting far more views than their channel usually does, which means the idea worked, not just the channel's size." },
      { target: ".vv-bar", title: "Narrow it down", body: "Pick a time range, Shorts or long videos, and the kind of hook, style or angle you want to study." },
      { target: ".vv-works", title: "What they have in common", body: "The hooks, styles and angles that show up most in these videos, with their typical score. Click one to filter by it." },
      { target: ".video-grid", title: "Watch without leaving", body: `Click a thumbnail to play it right here, then use the arrow keys to move through the rest. The lime number is the outlier score. ${HOVER_TIP}` },
    ],
  },
  {
    id: "shorts-channels-1",
    matches: (p) => p === "/research/shorts-channels",
    steps: [
      { title: "Shorts Channels", body: "Search the library of Shorts channels by niche, size and how fast they're growing." },
      { target: ".search-hero", title: "Search by topic or by channel", body: "Type a niche to find channels in it, or paste a channel's @handle to find ones like it." },
      { target: ".toolbar", title: "Sort and filter", body: "Sort by growth in the last day or two to catch channels taking off, or filter by size, age and language." },
      { target: ".channel-list", title: "Each channel at a glance", body: "Its size, how often it posts, and its latest Shorts. Track one to follow its growth every day." },
    ],
  },
  {
    id: "removed-1",
    matches: (p) => p === "/research/removed-channels",
    steps: [
      { title: "Removed Channels", body: "Channels YouTube took down. Their videos are gone, but what they made and how well it did is still here." },
      { target: ".proven-ideas", title: "Ideas nobody is making now", body: "Their biggest videos. The idea already proved it can pull views, and the channel that made it is gone. Write your own version in one click." },
      { target: ".channel-list", title: "The channels", body: "What each one looked like before it went: size, average views and niche." },
    ],
  },
  {
    id: "niche-finder-1",
    matches: (p) => p === "/research/niche-finder",
    steps: [
      { title: "Niche Finder", body: "Find niches where small channels are winning, and see what's working inside them." },
      { target: ".dash-hero", title: "Start with a topic", body: "Type a game, a hobby or any topic. You get its opportunity score, the channels doing well in it, and video ideas." },
      { target: ".ideas-columns, .niche-feature, .discover-tabs", title: "Read the results", body: `Higher scores mean more demand and less competition from big channels. ${HOVER_TIP}` },
    ],
  },
  {
    id: "tracked-1",
    matches: (p) => p === "/channels",
    steps: [
      { title: "Tracked Channels", body: "Channels you follow. Their numbers refresh every day, so you can see who's growing and what they just posted." },
      { target: ".tc-add", title: "Add one", body: "Paste a channel's @handle or link to start tracking it." },
      { target: ".tc-sum", title: "This week, all together", body: "Subscribers and views your tracked channels gained this week, and the best upload among them." },
      { target: ".tc-list-card", title: "Who's moving", body: "The line shows each channel's last week. Sort by this week's growth to see who's taking off." },
    ],
  },
  {
    id: "channel-1",
    matches: (p) => /^\/channels\/[^/]+$/.test(p),
    steps: [
      { title: "A channel, explained", body: "What this channel makes, what works for it, and how it's growing." },
      { target: ".ch-stats", title: "The key numbers", body: `Growth this week, how often it posts, its typical views and its hit rate. ${HOVER_TIP}` },
      { target: ".ch-charts", title: "Growth and uploads", body: "Run your cursor along the line to read any day. The bars are its recent uploads against its usual views." },
      { target: ".ch-patterns", title: "What works here", body: "Patterns in its best videos: format, length, posting day and title habits, each compared with the rest of its uploads." },
    ],
  },
  {
    id: "compare-1",
    matches: (p) => p === "/compare",
    steps: [
      { title: "Competitors", body: "Put your channel next to the channels you're up against, and see what's working for them that you could try." },
      { target: ".intel-tabs", title: "Switch views", body: "Each tab compares a different side: growth, uploads, and their best videos." },
    ],
  },
  {
    id: "analyze-1",
    matches: (p) => p === "/analyze",
    steps: [
      { title: "Analyze Video", body: "Paste any YouTube video or Short to see how it's doing against its channel and why it took off." },
      { target: ".av-form", title: "Paste a link", body: "Any video or Short link works. You can also paste one into the bar at the top of any page." },
    ],
  },
  {
    id: "connect-ai-1",
    matches: (p) => p === "/settings/connect-ai",
    steps: [
      { title: "Connect AI", body: "Let an AI assistant like Claude search your Outlier library and answer with real channels and numbers." },
      { target: ".ca-steps", title: "Three steps", body: "Make a token, paste the ready-made command into your assistant, then ask it something." },
    ],
  },
  {
    id: "referrals-1",
    matches: (p) => p === "/referrals",
    steps: [
      { title: "Refer friends", body: "Share your link. When a friend makes an account, you both get bonus credits." },
      { target: ".rf-track", title: "Milestones", body: "Bigger bonuses as more friends join. The line fills in as you go." },
    ],
  },
];

export function tourFor(pathname: string): Tour | null {
  return TOURS.find((t) => t.matches(pathname)) ?? null;
}
