/* eslint-disable @next/next/no-img-element -- YouTube images are already CDN-optimized */
import Link from "next/link";
import { Dropdown } from "@/components/dropdown";
import {
  BookmarkIcon,
  CalendarIcon,
  CompassIcon,
  ExternalIcon,
  EyeIcon,
  FilmIcon,
  MoreIcon,
  PlayCircleIcon,
  TrendingIcon,
  UsersIcon,
  ZapIcon,
} from "@/components/icons";
import { matchPercent } from "@/lib/services/similar-channels-service";
import { PRESENTATIONS, TONES, VIDEO_STYLES, termDescription, termLabel } from "@/lib/breakdowns/taxonomy";
import { formatCompact, formatMultiplier, hoursSince, timeAgo } from "@/lib/format";
import type { ShortsChannelWithPreviews } from "@/lib/services/research-service";
import { setChannelTracked } from "./actions";
import { CountUp } from "@/components/count-up";
import { explain } from "@/components/explain";

export function ChannelCard({
  channel,
  showVideos,
  badge,
  highlightGrowth = false,
  findSimilar = false,
}: {
  channel: ShortsChannelWithPreviews;
  showVideos: boolean;
  /** Emphasize the realtime growth row (when sorting by growth). */
  highlightGrowth?: boolean;
  /** e.g. the niche a trending pick was found in. */
  badge?: string;
  /** Offer "Find similar channels" (needs embeddings switched on). */
  findSimilar?: boolean;
}) {
  const youtubeUrl = `https://www.youtube.com/channel/${channel.youtube_channel_id}`;
  const topMultiplier = numberOrNull(channel.top_multiplier);

  return (
    <article className="channel-card">
      <header className="channel-card-head">
        <div className="channel-identity">
          {channel.thumbnail_url ? (
            <img className="avatar channel-avatar" src={channel.thumbnail_url} alt="" loading="lazy" />
          ) : (
            <div className="avatar channel-avatar" />
          )}
          <div style={{ minWidth: 0 }}>
            <div className="channel-name-row">
              <Link href={`/channels/${channel.youtube_channel_id}`} className="channel-name">
                {channel.title}
              </Link>
              <a href={youtubeUrl} target="_blank" rel="noreferrer" className="icon-link" aria-label={`Open ${channel.title} on YouTube`}>
                <ExternalIcon size={14} />
              </a>
              {badge ? <span className="niche-badge">{badge}</span> : null}
              {channel.faceless ? (
                <span className="trait-badge" title="No recurring creator on camera, judged from its Shorts thumbnails">
                  Faceless
                </span>
              ) : null}
              {channel.ypp ? (
                <span className="trait-badge trait-ypp" title="1,000+ subscribers and about 10M+ Shorts views in 90 days: the Partner Program bar (estimated from its recent Shorts)">
                  YPP eligible
                </span>
              ) : null}
              {channel.similarity !== undefined ? (
                <span className="match-badge" title="How closely this channel's uploads, topics and niche match">
                  {matchPercent(channel.similarity)}% match
                </span>
              ) : null}
            </div>
            <div className="channel-meta">
              <UsersIcon size={13} />
              <span>{channel.hidden_subscriber_count ? "Hidden" : formatCompact(channel.subscriber_count)}</span>
              {channel.country ? <span>· {channel.country}</span> : null}
              {channel.handle ? <span className="hide-narrow">· {channel.handle}</span> : null}
            </div>
          </div>
        </div>

        <div className="channel-pills">
          <span
            className="pill"
            {...explain({
              title: "Average views per Short",
              result: ["Average", formatCompact(channel.avg_short_views)],
              note: "Across its recent Shorts. One viral Short can pull this up a lot, so check the median below too.",
            })}
          >
            <EyeIcon size={14} />
            <strong>
              <CountUp value={formatCompact(channel.avg_short_views)} />
            </strong>
            <span className="pill-unit">AVG</span>
          </span>
          <span className="pill">
            <TrendingIcon size={14} />
            <strong>
              <CountUp value={formatCompact(channel.view_count)} />
            </strong>
            <span className="pill-unit">TOTAL</span>
          </span>
          <span className="pill" title="Videos on the channel">
            <FilmIcon size={14} />
            <strong>{formatCompact(channel.video_count)}</strong>
            <span className="pill-unit">{channel.video_count === 1 ? "video" : "videos"}</span>
          </span>
          <span className="pill" title="When the channel was created">
            <CalendarIcon size={14} />
            <span>{channel.channel_created_at ? `Started ${timeAgo(channel.channel_created_at)}` : "Start date unknown"}</span>
          </span>
          <form action={setChannelTracked}>
            <input type="hidden" name="channelId" value={channel.channel_id} />
            <input type="hidden" name="tracked" value={String(!channel.tracked)} />
            <button
              type="submit"
              className={`icon-button ${channel.tracked ? "is-active" : ""}`}
              aria-pressed={channel.tracked}
              aria-label={channel.tracked ? "Stop tracking channel" : "Track channel"}
              title={channel.tracked ? "Tracked · refreshed daily" : "Track this channel"}
            >
              <BookmarkIcon size={15} filled={channel.tracked} />
            </button>
          </form>
          {findSimilar ? (
            <Link
              href={`/research/shorts-channels?similar=${channel.channel_id}`}
              className="icon-button"
              title="Find similar channels"
              aria-label={`Find channels like ${channel.title}`}
            >
              <CompassIcon size={15} />
            </Link>
          ) : null}
          <Dropdown label={<MoreIcon size={16} />} align="end" className="icon-dropdown">
            <Link href={`/channels/${channel.youtube_channel_id}`} className="dropdown-item">
              View channel details
            </Link>
            <a href={youtubeUrl} target="_blank" rel="noreferrer" className="dropdown-item">
              Open on YouTube
            </a>
          </Dropdown>
        </div>
      </header>

      {channel.profile ? (
        <div className="channel-profile">
          <p className="channel-summary">{channel.profile.summary}</p>
          <div className="profile-tags">
            {channel.profile.mainStyle && channel.profile.mainStyle !== "other" ? (
              <span className="profile-tag" title={termDescription(VIDEO_STYLES, channel.profile.mainStyle)}>
                <span className="profile-tag-key">Style</span>
                {termLabel(VIDEO_STYLES, channel.profile.mainStyle)}
              </span>
            ) : null}
            {channel.profile.presentation ? (
              <span className="profile-tag" title={termDescription(PRESENTATIONS, channel.profile.presentation)}>
                <span className="profile-tag-key">Format</span>
                {termLabel(PRESENTATIONS, channel.profile.presentation)}
              </span>
            ) : null}
            {channel.profile.tone ? (
              <span className="profile-tag" title={termDescription(TONES, channel.profile.tone)}>
                <span className="profile-tag-key">Tone</span>
                {termLabel(TONES, channel.profile.tone)}
              </span>
            ) : null}
            {channel.profile.audience ? (
              <span className="profile-tag">
                <span className="profile-tag-key">For</span>
                {channel.profile.audience}
              </span>
            ) : null}
          </div>
          {channel.profile.pillars.length > 0 ? (
            <div className="profile-pillars" title="Recurring series and themes">
              {channel.profile.pillars.map((pillar) => (
                <span key={pillar}>{pillar}</span>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className={`growth-panel ${highlightGrowth ? "is-highlighted" : ""}`}>
        <div className="growth-panel-head">
          <span className="growth-label">
            <ZapIcon size={14} />
            Realtime
          </span>
          {channel.views_24h === null && channel.views_48h === null ? (
            <span className="growth-note">24h/48h growth appears after ~24 hours of snapshots</span>
          ) : null}
        </div>
        <div className="growth-tiles">
          <VphStat live={numberOrNull(channel.live_vph)} recent={numberOrNull(channel.recent_vph)} />
          {channel.views_24h === null && channel.views_48h === null ? null : (
            <>
              <GrowthStat label="views 24h" value={channel.views_24h} />
              <GrowthStat label="views 48h" value={channel.views_48h} />
              <GrowthStat label="subs 24h" value={channel.hidden_subscriber_count ? null : channel.subs_24h} />
              <GrowthStat label="subs 48h" value={channel.hidden_subscriber_count ? null : channel.subs_48h} />
            </>
          )}
        </div>
      </div>

      <div className="channel-facts">
        <span
          {...explain({
            title: "Shorts in the last 30 days",
            result: ["Posted", String(channel.shorts_last_30d)],
            note: channel.shorts_last_30d >= 20 ? "Posting most days. Channels that post often find a hit sooner." : channel.shorts_last_30d >= 8 ? "A steady few a week." : "Posting rarely right now.",
          })}
        >
          <strong>{channel.shorts_last_30d}</strong> Shorts/30d
        </span>
        <span
          className="dot-sep"
          {...explain({
            title: "Median views",
            result: ["Middle Short", formatCompact(channel.median_short_views)],
            note: "Line its recent Shorts up by views and take the one in the middle. This is what a normal Short does here, without the lucky hits.",
          })}
        >
          <strong>{formatCompact(channel.median_short_views)}</strong> median
        </span>
        <span
          className={`dot-sep ${topMultiplier !== null && topMultiplier >= 2.5 ? "signal-hot" : ""}`}
          {...explain({
            title: "Top Short",
            rows: [
              ["Its best Short", formatCompact(channel.top_short_views)],
              ["Its median Short", formatCompact(channel.median_short_views)],
            ],
            result: ["Best ÷ median", formatMultiplier(topMultiplier)],
            note: "How far its biggest hit beat a normal Short. A big number means one idea took off well past its usual audience.",
            signal: topMultiplier !== null && topMultiplier >= 2.5,
          })}
        >
          <strong>{formatMultiplier(topMultiplier)}</strong> top Short
        </span>
        <span className="facts-right muted">
          Last Short {timeAgo(channel.last_short_at)}
        </span>
      </div>

      {showVideos && channel.recentShorts.length > 0 ? (
        <div className="recent-shorts">
          <div className="recent-shorts-title">
            <PlayCircleIcon size={14} className="accent-icon" />
            Recent Shorts ({channel.recentShorts.length})
          </div>
          <div className="shorts-strip">
            {channel.recentShorts.map((video) => (
              <a
                key={video.youtube_video_id}
                href={`https://www.youtube.com/shorts/${video.youtube_video_id}`}
                target="_blank"
                rel="noreferrer"
                className="short-thumb"
                title={video.title}
              >
                {/* hqdefault (480px) instead of the stored maxres image: plenty for a 120px card, a fraction of the bytes. */}
                <img src={`https://i.ytimg.com/vi/${video.youtube_video_id}/hqdefault.jpg`} alt={video.title} loading="lazy" />
                <ShortMultiplier views={video.view_count} median={channel.median_short_views} />
                <span className="short-views">
                  <EyeIcon size={12} />
                  {formatCompact(video.view_count)}
                  <ShortVph views={video.view_count} publishedAt={video.published_at} monitored={numberOrNull(video.views_per_hour)} />
                </span>
              </a>
            ))}
          </div>
        </div>
      ) : null}
    </article>
  );
}

/** Postgres numerics can arrive as strings; normalize for display. */
function numberOrNull(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Channel views per hour: live (from monitoring checks) when available, otherwise the since-upload average of this week's Shorts. */
function VphStat({ live, recent }: { live: number | null; recent: number | null }) {
  const value = live ?? recent;
  return (
    <span
      className="growth-tile"
      data-direction={value ? "up" : "flat"}
      {...explain({
        title: "Views per hour",
        result: ["Right now", value === null ? "—" : `${formatCompact(Math.round(value))}/h`],
        note:
          live !== null
            ? "Measured from repeated checks on its recent Shorts: how fast they're gaining views at the moment."
            : "Its Shorts from the last 7 days, views divided by hours since each went up. A live rate appears once they've been checked a few times.",
      })}
    >
      <strong>{value === null ? "—" : <CountUp value={formatCompact(Math.round(value))} />}</strong>
      <span className="growth-tile-label">views/hr{live === null && recent !== null ? " · 7d avg" : ""}</span>
    </span>
  );
}

/** Views per hour for a recent Short (monitored value, else since upload). Hidden for Shorts older than a week. */
function ShortVph({ views, publishedAt, monitored }: { views: number; publishedAt: string; monitored: number | null }) {
  const ageHours = hoursSince(publishedAt);
  if (!Number.isFinite(ageHours) || ageHours > 7 * 24) return null;
  const vph = monitored ?? views / Math.max(ageHours, 1);
  return <span className="short-vph">· {formatCompact(Math.round(vph))}/h</span>;
}

/** Badge a recent Short that beat the channel's median by 1.5× or more. */
function ShortMultiplier({ views, median }: { views: number | null; median: number | null }) {
  if (!views || !median || median <= 0) return null;
  const multiplier = views / median;
  if (multiplier < 1.5) return null;
  return <span className="outlier-badge recent-multiplier">{formatMultiplier(multiplier)}</span>;
}

function GrowthStat({ label, value }: { label: string; value: number | null }) {
  if (value === null) {
    return (
      <span className="growth-tile">
        <strong className="muted">—</strong>
        <span className="growth-tile-label">{label}</span>
      </span>
    );
  }
  const direction = value > 0 ? "up" : value < 0 ? "down" : "flat";
  return (
    <span className="growth-tile" data-direction={direction}>
      <strong>
        <CountUp value={`${value > 0 ? "+" : value < 0 ? "−" : ""}${formatCompact(Math.abs(value))}`} />
      </strong>
      <span className="growth-tile-label">{label}</span>
    </span>
  );
}