import type { DatabaseClient } from "@/lib/database/client";
import { assertOk, unwrap, unwrapMaybe } from "@/lib/database/errors";
import type { TablesInsert, UserPreferencesRow } from "@/types/database";

export class PreferencesRepository {
  constructor(private readonly db: DatabaseClient) {}

  async findByUserId(userId: string): Promise<UserPreferencesRow | null> {
    return unwrapMaybe(
      await this.db.from("user_preferences").select("*").eq("user_id", userId).maybeSingle(),
      "user_preferences.find",
    );
  }

  /** Each account's own channel (the handle or link they gave), for the accounts that added one. */
  async ownChannels(): Promise<{ user_id: string; channel: string }[]> {
    const rows = unwrap(
      await this.db.from("user_preferences").select("user_id, channel").not("channel", "is", null).limit(5000),
      "user_preferences.ownChannels",
    );
    return rows.flatMap((r) => (r.channel ? [{ user_id: r.user_id, channel: r.channel }] : []));
  }

  async upsert(row: TablesInsert<"user_preferences">): Promise<UserPreferencesRow> {
    return unwrap(
      await this.db.from("user_preferences").upsert(row, { onConflict: "user_id" }).select("*").single(),
      "user_preferences.upsert",
    );
  }

  /** Save the user's own channel and competitor list (keeps the has_channel constraint consistent). */
  async updateChannels(userId: string, channel: string | null, competitors: string[]): Promise<void> {
    const patch = channel ? { has_channel: true, channel, competitors } : { competitors };
    assertOk(await this.db.from("user_preferences").update(patch).eq("user_id", userId), "user_preferences.updateChannels");
  }

  /** Clear answers and the completion flag so the user goes through onboarding again. */
  async reset(userId: string): Promise<void> {
    assertOk(
      await this.db
        .from("user_preferences")
        .update({
          goals: [],
          content_formats: [],
          niches: [],
          has_channel: null,
          channel: null,
          competitors: [],
          onboarding_completed_at: null,
        })
        .eq("user_id", userId),
      "user_preferences.reset",
    );
  }
}
