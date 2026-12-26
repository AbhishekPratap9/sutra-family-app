import { randomUUID } from "node:crypto";
import { z } from "zod";
import { verifyInvite } from "@/lib/call-invite";
import { assertSameOrigin, HttpError, parseJson, route } from "@/lib/http";
import { mintToken } from "@/lib/livekit";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

const schema = z.object({
  token: z.string().max(1000),
  consent: z.literal(true, "Agree to the recording to join."),
});

/** Public: the signed invite is the only credential. */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const { token } = await parseJson(request, schema);
  const invite = verifyInvite(token);
  if (!invite) throw new HttpError(401, "This link has expired. Ask for a new one.");
  await enforceRateLimit("livekitToken", `guest:${invite.memberId}`);

  // Removing the relative also revokes their link.
  const { data: member, error } = await createAdminClient()
    .from("family_members")
    .select("display_name")
    .eq("id", invite.memberId)
    .eq("family_id", invite.familyId)
    .maybeSingle();
  if (error) throw new Error(`Could not check the invite: ${error.message}`);
  if (!member) throw new HttpError(401, "This link is no longer valid.");

  return Response.json(
    await mintToken({
      familyId: invite.familyId,
      roomId: invite.memberId,
      identity: `guest:${invite.memberId}:${randomUUID().slice(0, 8)}`,
      name: member.display_name,
    }),
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
