import { randomUUID } from "node:crypto";
import { z } from "zod";
import { assertSameOrigin, parseJson, requireApiUser, route } from "@/lib/http";
import { mintToken, resolveCallRoom } from "@/lib/livekit";
import { enforceRateLimit } from "@/lib/security/rate-limit";

const schema = z.object({ roomId: z.guid() });

export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const { supabase, user } = await requireApiUser();
  const { roomId } = await parseJson(request, schema);
  const room = await resolveCallRoom(supabase, roomId);
  await enforceRateLimit("livekitToken", user.id);

  const { data: self } = await supabase
    .from("family_members")
    .select("display_name")
    .eq("family_id", room.familyId)
    .eq("user_id", user.id)
    .maybeSingle();

  return Response.json(
    await mintToken({
      familyId: room.familyId,
      roomId: room.roomId,
      // Unique per join, so a second tab or device does not evict the first.
      identity: `${user.id}:${randomUUID().slice(0, 8)}`,
      name: self?.display_name ?? "Family",
    }),
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
