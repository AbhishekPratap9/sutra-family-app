import { HttpError, parseUuid, requireApiUser, route } from "@/lib/http";
import { signAudioUrls } from "@/lib/storage";

/** Issues fresh 120-second URLs when the listener presses play. */
export const GET = route(async (_request: Request, context: { params: Promise<{ id: string }> }) => {
  const { supabase } = await requireApiUser();
  const { id } = await context.params;
  const { data, error } = await supabase
    .from("interactions")
    .select("source_audio_path, translated_audio_path")
    .eq("id", parseUuid(id))
    .maybeSingle();
  if (error) throw new Error(`Could not load the recording: ${error.message}`);
  if (!data) throw new HttpError(404, "Recording not found.");

  const urls = await signAudioUrls(supabase, [data.source_audio_path, data.translated_audio_path]);
  return Response.json(
    {
      original: data.source_audio_path ? (urls.get(data.source_audio_path) ?? null) : null,
      translated: data.translated_audio_path
        ? (urls.get(data.translated_audio_path) ?? null)
        : null,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
