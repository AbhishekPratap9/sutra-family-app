import { z } from "zod";
import {
  nextAgentTurn,
  openFacts,
  PSTN_BLOCK_MESSAGES,
  pstnBlock,
  voiceAgentConfig,
} from "@/lib/checkin";
import { getServerEnv } from "@/lib/env";
import { getMemberOr404 } from "@/lib/family";
import { assertSameOrigin, HttpError, parseJson, requireApiUser, route } from "@/lib/http";
import { findLanguage } from "@/lib/languages";
import { enforceRateLimit } from "@/lib/security/rate-limit";

export const maxDuration = 60;

const schema = z.object({ memberId: z.guid(), mode: z.enum(["web", "phone"]).default("web") });

export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const { supabase, user } = await requireApiUser();
  const { memberId, mode } = await parseJson(request, schema);
  const member = await getMemberOr404(supabase, memberId);

  if (mode === "phone") {
    const blocked = pstnBlock(member, getServerEnv().ENABLE_PSTN_VOICE_AGENTS === "true");
    if (blocked) throw new HttpError(403, PSTN_BLOCK_MESSAGES[blocked]);
    await enforceRateLimit("agentCall", user.id);
    // Deliberately not guessed: the outbound-call API contract is not in the
    // build spec or the installed SDKs. Add the dispatch here once confirmed;
    // its callback is handled by /api/webhooks/sarvam.
    throw new HttpError(501, "Outbound phone check-ins are not connected yet.");
  }

  const agent = voiceAgentConfig();
  const facts = await openFacts(supabase, member.id);
  if (agent) {
    const language = findLanguage(member.preferred_lang);
    return Response.json({
      mode: "voice-agent",
      ...agent,
      userIdentifier: member.id,
      languageName: language?.voice ? language.label.replace(" (India)", "") : null,
      agentVariables: { relative_name: member.display_name, open_follow_ups: facts.join("; ") },
    });
  }

  await enforceRateLimit("checkinTurn", user.id);
  return Response.json({ mode: "sandbox", ...(await nextAgentTurn(member, facts, [])) });
});
