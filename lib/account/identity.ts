import { cache } from "react";
import { greetingName } from "@/lib/analytics/dashboard";
import { getServices } from "@/lib/services";
import { matches, splitIdentifiers } from "@/lib/services/dashboard-service";
import type { ChannelRow } from "@/types/database";

/** Who someone is in the app: their channel when they've added one, otherwise a name from their profile or email. */
export interface Identity {
  /** The channel's name, or a first name from the profile or email. */
  name: string;
  /** The channel's avatar, when there is one. */
  avatar: string | null;
  /** The channel's @handle, when there is one. */
  handle: string | null;
  /** Whether the name comes from their channel. */
  fromChannel: boolean;
}

const handleOf = (channel: Pick<ChannelRow, "handle">) => (channel.handle ? (channel.handle.startsWith("@") ? channel.handle : `@${channel.handle}`) : null);

/**
 * The signed-in person's identity, once per request (the layout and the
 * Dashboard both ask). Reads stored data only; a lookup that fails falls back
 * to the email-based name rather than breaking the page.
 */
export const accountIdentity = cache(async (userId: string, email: string, fullName: string | null): Promise<Identity> => {
  const fallback: Identity = { name: greetingName(email, fullName), avatar: null, handle: null, fromChannel: false };
  try {
    const { repositories } = getServices();
    const prefs = await repositories.preferences.findByUserId(userId);
    const own = prefs?.channel ?? null;
    if (!own) return fallback;
    const { ids, handles } = splitIdentifiers([own]);
    const rows = await repositories.channels.findByIdentifiers(ids, handles);
    const channel = rows.find((c) => matches(c, own));
    if (!channel?.title) return fallback;
    return { name: channel.title, avatar: channel.thumbnail_url, handle: handleOf(channel), fromChannel: true };
  } catch {
    return fallback;
  }
});

/** Every account's channel (name, avatar, handle), keyed by user id, for the admin Accounts list. */
export async function channelIdentities(): Promise<Map<string, Omit<Identity, "fromChannel">>> {
  const { repositories } = getServices();
  const owned = await repositories.preferences.ownChannels();
  const { ids, handles } = splitIdentifiers(owned.map((o) => o.channel));
  const rows: ChannelRow[] = [];
  // findByIdentifiers returns at most 50 rows per call.
  const parts = [...ids.map((id) => ({ id })), ...handles.map((handle) => ({ handle }))];
  for (let i = 0; i < parts.length; i += 40) {
    const chunk = parts.slice(i, i + 40);
    rows.push(
      ...(await repositories.channels.findByIdentifiers(
        chunk.flatMap((p) => ("id" in p ? [p.id] : [])),
        chunk.flatMap((p) => ("handle" in p ? [p.handle] : [])),
      )),
    );
  }
  const result = new Map<string, Omit<Identity, "fromChannel">>();
  for (const { user_id, channel } of owned) {
    const row = rows.find((c) => matches(c, channel));
    if (row?.title) result.set(user_id, { name: row.title, avatar: row.thumbnail_url, handle: handleOf(row) });
  }
  return result;
}
