import { describe, expect, it } from "vitest";
import type { NicheChannel, NicheVideo } from "@/lib/niches/analysis";
import { easeFor, hotScore, libraryWeights, smallChannelsIn, looksLikeNiche, monthlyViewsOf, newcomersIn, rpmTierOf, sortDiscovered, totalScore, type DiscoveredNiche } from "@/lib/niches/discover";
import { adjustRpm, audienceAdjustment } from "@/lib/niches/revenue";

const NOW = new Date("2026-10-07T00:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();

function video(id: string, channel: string, views: number, age: number): NicheVideo {
  return { id, youtube_video_id: id, channel_id: channel, title: id, tags: [], format: "short", view_count: views, like_count: null, comment_count: null, published_at: daysAgo(age), outlier_score: null };
}

function channel(id: string, ageDays: number): NicheChannel {
  return { id, youtube_channel_id: id, title: `Channel ${id}`, thumbnail_url: null, subscriber_count: 500, published_at: daysAgo(ageDays) };
}

function niche(term: string, scores: DiscoveredNiche["scores"], total = 50): DiscoveredNiche {
  return { term, scores, total } as DiscoveredNiche;
}

describe("discover", () => {
  it("judges a niche by how channels under a year old did there", () => {
    const channels = new Map([
      ["a", channel("a", 60)],
      ["b", channel("b", 200)],
      ["c", channel("c", 100)],
      ["old", channel("old", 2_000)],
    ]);
    const videos = [
      video("a1", "a", 40_000, 20),
      video("a2", "a", 2_000, 10),
      video("b1", "b", 3_000, 30),
      // Too fresh to count against the channel yet.
      video("c1", "c", 50, 1),
      // An old channel's hit says nothing about starting now.
      video("o1", "old", 900_000, 20),
    ];
    const n = newcomersIn(videos, channels, "shorts", NOW);
    expect(n.channels).toBe(2);
    expect(n.hits).toBe(1);
    expect(n.best).toMatchObject({ channelTitle: "Channel a", views: 40_000, channelMonths: 2 });
  });

  it("sizes the audience from views per day, scaled up to the library", () => {
    const videos = [video("v1", "a", 70_000, 7), video("v2", "a", 3_000, 1)];
    // 10K a day for the first, a day-old upload counted as a week old: 10K + ~429 a day.
    expect(monthlyViewsOf(videos, NOW)).toBe(Math.round((10_000 + 3_000 / 7) * 30));
    expect(monthlyViewsOf(videos, NOW, () => 4)).toBe(Math.round((10_000 + 3_000 / 7) * 4 * 30));
  });

  it("weights sampled uploads by how many library uploads they stand for", () => {
    const slices = [
      { from: new Date(daysAgo(20)), to: new Date(daysAgo(10)), count: 10 },
      { from: new Date(daysAgo(10)), to: NOW, count: 100 },
    ];
    const weightOf = libraryWeights([video("a", "x", 1, 15), video("b", "x", 1, 15), video("c", "x", 1, 5)], slices);
    expect(weightOf(daysAgo(15))).toBe(5);
    expect(weightOf(daysAgo(5))).toBe(100);
    expect(weightOf(daysAgo(40))).toBe(1);
  });

  it("puts niches strong on everything ahead of ones great at one thing", () => {
    const allRound = niche("all round", { hot: 60, rpm: 30, views: 60, audience: 60, untapped: 60, easy: 60 }, 60);
    const oneTrick = niche("one trick", { hot: 10, rpm: 30, views: 99, audience: 99, untapped: 99, easy: 60 }, 70);
    const weak = niche("weak", { hot: 20, rpm: 30, views: 20, audience: 20, untapped: 20, easy: 20 }, 20);
    expect(sortDiscovered([oneTrick, weak, allRound], "best")[0]).toBe(oneTrick);
    expect(sortDiscovered([oneTrick, weak, allRound], "bets").map((n) => n.term)).toEqual(["all round", "one trick", "weak"]);
  });

  it("ranks a big niche small channels break into over a bigger one only the big accounts get watched in", () => {
    // Fortnite: a huge audience, almost none of it on small channels.
    const crowded = niche("crowded", { hot: 45, rpm: 25, views: 65, audience: 90, untapped: 20, easy: 90 }, 40);
    const open = niche("open", { hot: 70, rpm: 45, views: 60, audience: 55, untapped: 65, easy: 85 }, 60);
    const tiny = niche("tiny", { hot: 75, rpm: 45, views: 40, audience: 5, untapped: 70, easy: 85 }, 35);
    const middling = niche("middling", { hot: 50, rpm: 45, views: 50, audience: 50, untapped: 40, easy: 85 }, 45);
    expect(sortDiscovered([crowded, tiny, middling, open], "bets")[0]!.term).toBe("open");
    expect(sortDiscovered([crowded, tiny, middling, open], "hot").map((n) => n.term)).toEqual(["tiny", "open", "middling", "crowded"]);
  });

  it("ranks a board kept before small-channel hits were scored without failing", () => {
    const old = { term: "old", scores: { rpm: 50, views: 50, audience: 50, untapped: 50, easy: 50 }, total: 50 } as unknown as DiscoveredNiche;
    expect(sortDiscovered([old, niche("new", { hot: 50, rpm: 50, views: 50, audience: 50, untapped: 50, easy: 50 })], "bets")).toHaveLength(2);
  });


  it("moves RPM for who's watching: country, kids, and mid-roll length", () => {
    const us = ["a", "b", "c"].map((c) => ({ channelId: c, country: "US", madeForKids: false, minutes: null, views: 10_000 }));
    const ph = ["a", "b", "c"].map((c) => ({ channelId: c, country: "PH", madeForKids: false, minutes: null, views: 10_000 }));
    expect(audienceAdjustment(us, "shorts")).toMatchObject({ factor: 1.4, note: expect.stringContaining("high-paying") });
    expect(audienceAdjustment(ph, "shorts")).toMatchObject({ factor: 0.3, note: expect.stringContaining("the Philippines") });
    // Two channels with a country say too little: geography stays neutral.
    expect(audienceAdjustment(us.slice(0, 2), "shorts").factor).toBe(1);
    const kids = us.map((s) => ({ ...s, country: null, madeForKids: true }));
    expect(audienceAdjustment(kids, "shorts")).toMatchObject({ factor: 0.3, note: expect.stringContaining("made-for-kids") });
    const short = us.map((s) => ({ ...s, country: null, minutes: 4 }));
    expect(audienceAdjustment(short, "long_form").factor).toBe(0.85);
    expect(audienceAdjustment(short, "shorts").factor).toBe(1);
    expect(adjustRpm([0.02, 0.06], 1.4, "shorts")).toEqual([0.028, 0.084]);
  });

  it("drops mined names that aren't niches", () => {
    const channels = new Map(["a", "b", "c", "d", "e"].map((id) => [id, { ...channel(id, 900), title: `Creator ${id.repeat(3)}x` }]));
    const titled = (term: string, ids: string[]) => ids.map((c, i) => ({ ...video(`${c}${i}`, c, 1_000, 10), title: `my ${term} run` }));
    expect(looksLikeNiche("comic dub", titled("comic dub", ["a", "b", "c", "d"]), channels)).toBe(true);
    // Hashtags run together.
    expect(looksLikeNiche("mlbb10th allinmlbb", titled("mlbb10th allinmlbb", ["a", "b", "c", "d"]), channels)).toBe(false);
    // Only ever a hashtag, never said in a title.
    const tagged = ["a", "b", "c", "d"].map((c) => ({ ...video(c, c, 1_000, 10), title: "gg #doorsarchives" }));
    expect(looksLikeNiche("doorsarchives", tagged, channels)).toBe(false);
    // A creator's own name.
    const named = new Map([...channels, ["e", { ...channel("e", 900), title: "HummusThunder" }]]);
    expect(looksLikeNiche("hummus thunder", titled("hummus thunder", ["a", "b", "c", "e", "e"]), named)).toBe(false);
    // One creator under four channel names.
    const one = new Map(["SnappiyTV", "Snapiyy TV", "Snappiy", "Snapiyy"].map((title, i) => [String(i), { ...channel(String(i), 900), title }]));
    expect(looksLikeNiche("console champion", titled("console champion", ["0", "1", "2", "3"]), one)).toBe(false);
  });

  it("tiers RPM per format", () => {
    expect(rpmTierOf([8, 20], "long_form")).toBe("high");
    expect(rpmTierOf([1, 3], "long_form")).toBe("low");
    expect(rpmTierOf([0.08, 0.25], "shorts")).toBe("high");
    expect(rpmTierOf([0.01, 0.04], "shorts")).toBe("low");
  });

  it("rates faceless formats easier than filmed ones", () => {
    const facts = easeFor("history facts", "Education & Explainers", "shorts", null);
    const travel = easeFor("van life", "Travel & Outdoors", "long_form", 25);
    expect(facts.score).toBeGreaterThan(travel.score);
    expect(travel.note).toMatch(/filming/);
  });
});

describe("totalScore", () => {
  it("drags a niche down for one weak part instead of averaging it away", () => {
    const even = totalScore({ hot: 60, rpm: 60, views: 60, audience: 60, untapped: 60, easy: 60 });
    const lopsided = totalScore({ hot: 80, rpm: 5, views: 80, audience: 80, untapped: 80, easy: 80 });
    expect(lopsided).toBeLessThan(even);
  });

  it("spreads strong and weak niches apart", () => {
    expect(totalScore({ hot: 85, rpm: 85, views: 85, audience: 85, untapped: 85, easy: 85 })).toBeGreaterThanOrEqual(95);
    expect(totalScore({ hot: 30, rpm: 30, views: 30, audience: 30, untapped: 30, easy: 30 })).toBeLessThanOrEqual(15);
  });
});

describe("smallChannelsIn and hotScore", () => {
  const now = new Date("2026-12-19T00:00:00Z");
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const ch = (id: string, subs: number | null) => [id, { id, youtube_channel_id: id, title: `Channel ${id}`, thumbnail_url: null, subscriber_count: subs }] as const;
  const up = (id: string, channel: string, views: number, days = 10) =>
    ({ id, youtube_video_id: id, channel_id: channel, title: id, tags: [], format: "short", view_count: views, like_count: null, comment_count: null, published_at: ago(days), outlier_score: null }) as NicheVideo;

  it("counts only channels under 100K subscribers, judged on settled uploads", () => {
    const channels = new Map([ch("a", 5_000), ch("b", 40_000), ch("big", 2_000_000), ch("hidden", null)]);
    const small = smallChannelsIn(
      [up("a1", "a", 250_000), up("a2", "a", 20_000), up("b1", "b", 30_000), up("b2", "b", 900_000, 1), up("big1", "big", 5_000_000), up("h1", "hidden", 3_000_000)],
      channels,
      "shorts",
      now,
    );
    expect(small).toMatchObject({ channels: 2, hits: 1, bar: 100_000, medianViews: 30_000 });
    expect(small.best?.channelTitle).toBe("Channel a");
  });

  it("scores many small channels hitting above one lucky one, and a niche where they get nothing lowest", () => {
    const many = hotScore({ channels: 20, hits: 10, bar: 100_000, medianViews: 60_000, best: null }, "shorts");
    const lucky = hotScore({ channels: 1, hits: 1, bar: 100_000, medianViews: 400_000, best: null }, "shorts");
    const cold = hotScore({ channels: 30, hits: 1, bar: 100_000, medianViews: 3_000, best: null }, "shorts");
    expect(many).toBeGreaterThan(lucky);
    expect(lucky).toBeGreaterThan(cold);
    expect(hotScore({ channels: 0, hits: 0, bar: 100_000, medianViews: null, best: null }, "shorts")).toBe(0);
  });
});
