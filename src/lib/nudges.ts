import "server-only";
import { cadenceStatus } from "@/lib/cadence";
import { sendPush } from "@/lib/push";
import { isWithinQuietHours } from "@/lib/security/sanitize";
import { AUDIO_BUCKET } from "@/lib/storage";
import type { AdminSupabase } from "@/lib/supabase/admin";
import type { FamilyMemberRow, PushSubscriptionRow } from "@/lib/supabase/database.types";

const DAY_MS = 86_400_000;
const PAGE = 1000;

export type NudgeReport = { checked: number; sent: number; failed: number; purgedAudio: number };

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/** Supabase caps each response, so read in pages until a short one. */
async function allRows<T>(what: string, page: (from: number, to: number) => Page<T>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error || !data) throw new Error(`Could not load ${what}: ${error?.message}`);
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

/**
 * Sends "time to call" reminders. A relative is nudged about at most once a
 * day, never while they or the recipient are in quiet hours.
 */
export async function dispatchNudges(admin: AdminSupabase, now = new Date()): Promise<NudgeReport> {
  const members = await allRows<FamilyMemberRow>("members", (from, to) =>
    admin.from("family_members").select("*").order("created_at", { ascending: true }).range(from, to),
  );
  const families = await allRows("families", (from, to) =>
    admin.from("families").select("id, created_by").order("id").range(from, to),
  );
  const owners = new Map(families.map((family) => [family.id, family.created_by]));

  const since = new Date(now.getTime() - DAY_MS).toISOString();
  const recent = await allRows("nudges", (from, to) =>
    admin
      .from("scheduled_nudges")
      .select("member_id")
      .eq("status", "sent")
      .gte("run_at", since)
      .order("id")
      .range(from, to),
  );
  const nudged = new Set(recent.map((row) => row.member_id));

  const subscriptions = new Map<string, PushSubscriptionRow[]>();
  async function subscriptionsFor(userId: string) {
    let list = subscriptions.get(userId);
    if (!list) {
      const { data, error } = await admin
        .from("push_subscriptions")
        .select("*")
        .eq("user_id", userId);
      if (error) throw new Error(`Could not load subscriptions: ${error.message}`);
      list = data;
      subscriptions.set(userId, list);
    }
    return list;
  }

  const report: NudgeReport = { checked: 0, sent: 0, failed: 0, purgedAudio: 0 };

  for (const member of members) {
    report.checked += 1;
    const owner = owners.get(member.family_id);
    const status = cadenceStatus(member, now);
    if (!status.overdue || nudged.has(member.id) || isWithinQuietHours(now, member)) continue;

    const household = members.filter((other) => other.family_id === member.family_id);
    const recipients = new Set(
      [owner, ...household.map((other) => other.user_id)].filter(
        // Nobody is reminded to call themselves.
        (id): id is string => Boolean(id) && id !== member.user_id,
      ),
    );

    let delivered = false;
    let attempted = false;
    for (const userId of recipients) {
      const self = household.find((other) => other.user_id === userId);
      if (self && isWithinQuietHours(now, self)) continue;
      for (const subscription of await subscriptionsFor(userId)) {
        attempted = true;
        const result = await sendPush(subscription, {
          title: `Time to call ${member.display_name}`,
          body:
            status.daysSinceContact === null
              ? "You have not been in touch yet."
              : `It has been ${status.daysSinceContact} days.`,
          memberId: member.id,
        });
        if (result === "sent") delivered = true;
        else report.failed += 1;
        if (result === "gone") {
          await admin.from("push_subscriptions").delete().eq("id", subscription.id);
        }
      }
    }

    if (attempted) {
      const { error } = await admin.from("scheduled_nudges").insert({
        family_id: member.family_id,
        member_id: member.id,
        run_at: now.toISOString(),
        nudge_type: "push_reminder",
        status: delivered ? "sent" : "failed",
      });
      if (error) throw new Error(`Could not record nudge: ${error.message}`);
      if (delivered) report.sent += 1;
    }
  }

  report.purgedAudio = await purgeExpiredAudio(admin, now);
  return report;
}

/** Enforces interactions.retention_expires_at: recordings go, text stays. */
export async function purgeExpiredAudio(admin: AdminSupabase, now = new Date()): Promise<number> {
  const { data, error } = await admin
    .from("interactions")
    .select("id, family_id, source_audio_path, translated_audio_path")
    .lt("retention_expires_at", now.toISOString())
    .or("source_audio_path.not.is.null,translated_audio_path.not.is.null")
    .limit(200);
  if (error) throw new Error(`Could not load expired audio: ${error.message}`);

  let purged = 0;
  for (const row of data) {
    // The service role bypasses RLS, so re-check the folder before deleting.
    const paths = [row.source_audio_path, row.translated_audio_path].filter(
      (path): path is string => Boolean(path?.startsWith(`${row.family_id}/`)),
    );
    if (paths.length > 0) {
      const { error: removeError } = await admin.storage.from(AUDIO_BUCKET).remove(paths);
      if (removeError) {
        console.error("Retention purge failed:", removeError.message);
        continue;
      }
      purged += paths.length;
    }
    await admin
      .from("interactions")
      .update({ source_audio_path: null, translated_audio_path: null })
      .eq("id", row.id);
  }
  return purged;
}
