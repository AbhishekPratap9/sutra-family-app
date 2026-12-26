import { z } from "zod";
import { createInvite } from "@/lib/call-invite";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { publicEnv } from "@/lib/env.public";
import { getMemberOr404 } from "@/lib/family";
import { assertSameOrigin, parseJson, requireApiUser, route } from "@/lib/http";
import { enforceRateLimit } from "@/lib/security/rate-limit";

export const maxDuration = 60;

const schema = z.object({ memberId: z.guid() });

export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const { supabase, user } = await requireApiUser();
  const { memberId } = await parseJson(request, schema);
  // RLS makes this the family check.
  const member = await getMemberOr404(supabase, memberId);
  await enforceRateLimit("callInvite", user.id);

  const { data: self } = await supabase
    .from("family_members")
    .select("display_name")
    .eq("family_id", member.family_id)
    .eq("user_id", user.id)
    .maybeSingle();
  const inviter = (self?.display_name ?? "Your family").slice(0, 80);

  const token = createInvite({ familyId: member.family_id, memberId: member.id, inviter });
  // Never build an emailed link from the Host header when a fixed URL is set.
  const base = publicEnv.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin;
  // In the fragment, so the token stays out of server logs.
  const link = `${base.replace(/\/$/, "")}/join#${token}`;
  const subject = `${inviter} is calling you on Sutra`;
  const text = [
    `Hello ${member.display_name},`,
    "",
    `${inviter} is inviting you to a voice call. No camera is used.`,
    `Join here: ${link}`,
    "",
    "The call is recorded and turned into text for your family's private timeline.",
    "The link works for 60 minutes.",
  ].join("\n");

  let sent = false;
  let reason: "no_email" | "not_configured" | "failed" | null = null;
  if (!member.email) reason = "no_email";
  else if (!isEmailConfigured()) reason = "not_configured";
  else {
    try {
      await sendEmail({ to: member.email, subject, text });
      sent = true;
    } catch (error) {
      // The message can quote the address, so log only the kind of failure.
      console.error("Invite email failed:", (error as { code?: string }).code ?? "unknown");
      reason = "failed";
    }
  }

  return Response.json(
    { sent, reason, link, email: member.email, subject, text },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
