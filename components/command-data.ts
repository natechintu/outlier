"use server";

import { requireApprovedUser } from "@/lib/auth/session";
import { readSavedNiches } from "@/lib/niches/saved";
import { getServices } from "@/lib/services";

export interface CommandChannel {
  id: string;
  title: string;
  handle: string | null;
  thumbnail: string | null;
  subscribers: number | null;
}

export interface CommandData {
  channels: CommandChannel[];
  niches: string[];
}

/** What the command menu can jump to besides pages: this account's tracked channels and saved niches. Reads stored data only. */
export async function commandData(): Promise<CommandData> {
  const current = await requireApprovedUser();
  const channels = await getServices()
    .repositories.channels.listFollowed(current.user.id, { limit: 200 })
    .catch(() => []);
  return {
    channels: channels.map((c) => ({
      id: c.youtube_channel_id,
      title: c.title,
      handle: c.handle ? (c.handle.startsWith("@") ? c.handle : `@${c.handle}`) : null,
      thumbnail: c.thumbnail_url,
      subscribers: c.subscriber_count,
    })),
    niches: readSavedNiches(current.user.user_metadata).map((n) => n.topic),
  };
}
