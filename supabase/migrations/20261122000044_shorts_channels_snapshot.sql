-- Shorts channels, fast.
--
-- public.shorts_channels was a plain view. Every search numbered all ~1M
-- videos by channel (a row_number over the whole table, used twice, so
-- Postgres built it in full each time), aggregated every channel, and only
-- then filtered. Each search took 5-6.5s, even when narrowed to 100 channels,
-- so the Dashboard and Shorts Channels loading at the same time ran past the
-- API's 8s statement timeout.
--
-- Now:
-- 1. shorts_channel_stats_live works a channel's numbers out from its own
--    latest 50 videos (straight off videos_channel_published_idx).
-- 2. shorts_channel_stats_snapshot keeps those numbers for every channel,
--    along with the last_synced_at they were worked out at. pg_cron refreshes
--    it every 10 minutes.
-- 3. shorts_channels reads the snapshot, and works out live any channel whose
--    last_synced_at has moved since (or that the snapshot hasn't seen yet), so
--    a channel that was just added or synced shows its new numbers straight away.
-- shorts_channels keeps the same columns, in the same order, meaning the same
-- things. Between refreshes, numbers that move without a channel sync (live
-- views per hour, the 7-day window) can be up to 10 minutes old.

-- ---------------------------------------------------------------------------
-- 1. A channel's numbers, worked out live.
-- ---------------------------------------------------------------------------
create or replace view public.shorts_channel_stats_live
with (security_invoker = true) as
select
  c.id             as channel_id,
  c.last_synced_at as synced_at,
  s.videos_sampled,
  s.shorts_sampled,
  s.avg_short_views,
  s.median_short_views,
  s.top_short_views,
  s.last_short_at,
  s.shorts_last_30d,
  s.shorts_last_28d,
  s.avg_engagement,
  s.recent_vph,
  s.live_vph,
  -- Shorts among the 50 at 2x the channel's median or more.
  (
    select count(*)
    from unnest(s.short_views) as x(view_count)
    where s.median_short_views > 0 and x.view_count >= 2 * s.median_short_views
  ) as big_hits,
  latest.view_count       as latest_view_count,
  latest.subscriber_count as latest_subscriber_count,
  latest.captured_at      as latest_captured_at,
  d1.view_count           as d1_view_count,
  d1.subscriber_count     as d1_subscriber_count,
  d2.view_count           as d2_view_count,
  d2.subscriber_count     as d2_subscriber_count
from public.channels c
cross join lateral (
  select
    count(*)                                                                   as videos_sampled,
    count(*) filter (where format = 'short')                                   as shorts_sampled,
    avg(view_count) filter (where format = 'short')                            as avg_short_views,
    percentile_cont(0.5) within group (order by view_count::double precision) filter (where format = 'short') as median_short_views,
    max(view_count) filter (where format = 'short')                            as top_short_views,
    max(published_at) filter (where format = 'short')                          as last_short_at,
    count(*) filter (where format = 'short' and published_at > now() - interval '30 days') as shorts_last_30d,
    count(*) filter (where format = 'short' and published_at > now() - interval '28 days') as shorts_last_28d,
    avg((coalesce(like_count, 0) + coalesce(comment_count, 0))::numeric / nullif(view_count, 0))
      filter (where format = 'short' and (like_count is not null or comment_count is not null)) as avg_engagement,
    avg(view_count::numeric / greatest(extract(epoch from (now() - published_at)) / 3600, 1))
      filter (where format = 'short' and published_at > now() - interval '7 days') as recent_vph,
    sum(views_per_hour)
      filter (where format = 'short' and views_per_hour is not null and last_checked_at > now() - interval '6 hours') as live_vph,
    array_agg(view_count) filter (where format = 'short')                      as short_views
  from (
    -- The same 50 the old view sampled: the channel's latest Shorts and long videos.
    select v.format, v.view_count, v.like_count, v.comment_count, v.published_at, v.views_per_hour, v.last_checked_at
    from public.videos v
    where v.channel_id = c.id and v.format in ('short', 'long_form')
    order by v.published_at desc
    limit 50
  ) recent
) s
left join lateral (
  select cs.view_count, cs.subscriber_count, cs.captured_at
  from public.channel_snapshots cs
  where cs.channel_id = c.id
  order by cs.captured_at desc
  limit 1
) latest on true
left join lateral (
  select cs.view_count, cs.subscriber_count
  from public.channel_snapshots cs
  where cs.channel_id = c.id
    and cs.captured_at between latest.captured_at - interval '36 hours' and latest.captured_at - interval '18 hours'
  order by abs(extract(epoch from (cs.captured_at - (latest.captured_at - interval '24 hours'))))
  limit 1
) d1 on true
left join lateral (
  select cs.view_count, cs.subscriber_count
  from public.channel_snapshots cs
  where cs.channel_id = c.id
    and cs.captured_at between latest.captured_at - interval '60 hours' and latest.captured_at - interval '40 hours'
  order by abs(extract(epoch from (cs.captured_at - (latest.captured_at - interval '48 hours'))))
  limit 1
) d2 on true;

-- shorts_channels runs as its caller, so whoever can read it needs these too.
revoke all on public.shorts_channel_stats_live from anon, authenticated;
grant select on public.shorts_channel_stats_live to authenticated;

-- ---------------------------------------------------------------------------
-- 2. The snapshot.
-- ---------------------------------------------------------------------------
create materialized view if not exists public.shorts_channel_stats_snapshot as
select * from public.shorts_channel_stats_live
with data;

-- Lets the refresh run CONCURRENTLY, so searches never wait on it.
create unique index if not exists shorts_channel_stats_snapshot_channel_idx
  on public.shorts_channel_stats_snapshot (channel_id);

revoke all on public.shorts_channel_stats_snapshot from anon, authenticated;
grant select on public.shorts_channel_stats_snapshot to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select on public.shorts_channel_stats_live, public.shorts_channel_stats_snapshot to service_role;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. shorts_channels: the snapshot, plus any channel synced since it was taken.
-- ---------------------------------------------------------------------------
create or replace view public.shorts_channels
with (security_invoker = true) as
with moved as materialized (
  -- Channels whose snapshot row is out of date or missing. Materialized so this
  -- short list is found first and only these channels are worked out live.
  select fresh.id
  from public.channels fresh
  left join public.shorts_channel_stats_snapshot m on m.channel_id = fresh.id
  where m.channel_id is null or fresh.last_synced_at is distinct from m.synced_at
), stats as (
  select m.*, false as live
  from public.shorts_channel_stats_snapshot m
  union all
  select l.*, true as live
  from moved
  cross join lateral (
    -- offset 0 keeps this per channel rather than letting it run for every channel.
    select * from public.shorts_channel_stats_live l where l.channel_id = moved.id offset 0
  ) l
)
select
  c.id                  as channel_id,
  c.youtube_channel_id,
  c.title,
  c.handle,
  c.thumbnail_url,
  c.country,
  c.published_at        as channel_created_at,
  c.subscriber_count,
  c.hidden_subscriber_count,
  c.view_count,
  c.video_count,
  c.tracked,
  c.last_synced_at,
  s.videos_sampled,
  s.shorts_sampled,
  -- Every channel has a row now, some with no videos, hence the nullif.
  round(s.shorts_sampled::numeric / nullif(s.videos_sampled, 0)::numeric, 4) as shorts_share,
  round(s.avg_short_views)::bigint                        as avg_short_views,
  round(s.median_short_views::numeric)::bigint            as median_short_views,
  s.top_short_views,
  s.last_short_at,
  s.shorts_last_30d,
  (s.latest_view_count - s.d1_view_count)                as views_24h,
  (s.latest_view_count - s.d2_view_count)                as views_48h,
  (s.latest_subscriber_count - s.d1_subscriber_count)    as subs_24h,
  (s.latest_subscriber_count - s.d2_subscriber_count)    as subs_48h,
  s.latest_captured_at                                   as stats_captured_at,
  round(s.avg_engagement, 5)                                                       as avg_engagement,
  round(s.shorts_last_28d::numeric / 4, 2)                                          as shorts_per_week,
  round(s.avg_short_views / nullif(c.subscriber_count, 0)::numeric, 3)              as views_per_sub,
  round(s.big_hits::numeric / nullif(s.shorts_sampled, 0)::numeric, 4)              as hit_rate,
  round(s.top_short_views::numeric / nullif(s.median_short_views, 0)::numeric, 2)   as top_multiplier,
  c.content_language,
  (c.content_language is distinct from 'other')                                     as is_target_language,
  round(s.recent_vph, 1)                                                            as recent_vph,
  round(s.live_vph, 1)                                                              as live_vph,
  c.niche_id,
  c.niche_category,
  c.niche_labels,
  c.quality_flags,
  c.niche_confidence,
  -- 0-100. High when a channel's Shorts pull far more views than its size predicts,
  -- often beat its own median, are still posting, and it isn't already huge.
  round((100 * (
      0.35 * least(ln(1 + coalesce(s.avg_short_views / nullif(c.subscriber_count, 0), 0)) / ln(501), 1)
    + 0.20 * least(s.big_hits::numeric / nullif(s.shorts_sampled, 0) / 0.3, 1)
    + 0.15 * least(ln(1 + coalesce(s.avg_short_views, 0)) / ln(1000001), 1)
    + 0.15 * (case when s.last_short_at > now() - interval '30 days' then 1 when s.last_short_at > now() - interval '90 days' then 0.5 else 0 end)
    + 0.15 * (case
        when c.subscriber_count is null then 0.5
        when c.subscriber_count < 10000 then 1
        when c.subscriber_count < 100000 then 0.85
        when c.subscriber_count < 500000 then 0.55
        when c.subscriber_count < 1000000 then 0.3
        else 0 end)
  ))::numeric, 1)                                                                   as underrated_score
from stats s
join public.channels c on c.id = s.channel_id
where s.shorts_sampled >= 3
  and s.shorts_sampled::numeric / nullif(s.videos_sampled, 0)::numeric >= 0.6
  -- A snapshot row only counts while the channel hasn't synced since; after that its live row stands in.
  and (s.live or c.last_synced_at is not distinct from s.synced_at);

-- ---------------------------------------------------------------------------
-- 4. Refresh every 10 minutes.
-- ---------------------------------------------------------------------------
-- pg_cron ships with Supabase; the in-memory test database doesn't have it, and
-- there shorts_channels still works, just with every channel worked out live.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    -- Scheduling by name replaces the job if this runs again, rather than adding a second one.
    perform cron.schedule(
      'refresh-shorts-channel-stats',
      '*/10 * * * *',
      'refresh materialized view concurrently public.shorts_channel_stats_snapshot'
    );
  end if;
end $$;
