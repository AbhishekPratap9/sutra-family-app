import { historySchema, nextAgentTurn, openFacts } from "@/lib/checkin";
import { getMemberOr404 } from "@/lib/family";
import {
  assertSameOrigin,
  HttpError,
  parseUuid,
  requireApiUser,
  route,
} from "@/lib/http";
import { transcribe } from "@/lib/sarvam/stt";
import { assertContentLength, validateAudioFile } from "@/lib/security/audio-validation";
import { enforceRateLimit } from "@/lib/security/rate-limit";

export const maxDuration = 60;

/** One sandbox turn: the relative's speech in, the assistant's next line out. */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const { supabase, user } = await requireApiUser();
  await enforceRateLimit("checkinTurn", user.id);
  assertContentLength(request);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new HttpError(400, "Expected a multipart form upload.");
  }
  const member = await getMemberOr404(supabase, parseUuid(String(form.get("memberId") ?? "")));
  let history;
  try {
    history = historySchema.parse(JSON.parse(String(form.get("history") ?? "[]")));
  } catch {
    throw new HttpError(400, "The conversation history is invalid.");
  }
  const audio = await validateAudioFile(form.get("file"));

  const heard = await transcribe({
    audio: audio.bytes,
    mimeType: audio.mimeType,
    filename: `turn.${audio.ext}`,
    keyterms: member.keyterms,
  });
  if (!heard.transcript) throw new HttpError(422, "No speech was heard.");

  const next = await nextAgentTurn(member, await openFacts(supabase, member.id), [
    ...history,
    { role: "relative", text: heard.transcript.slice(0, 1000) },
  ]);
  return Response.json({ heard: heard.transcript, ...next });
});
