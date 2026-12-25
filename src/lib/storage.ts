import "server-only";
import type { ServerSupabase } from "@/lib/supabase/server";

export const AUDIO_BUCKET = "voice-audio";
export const SIGNED_URL_TTL_SECONDS = 120;

export async function uploadAudio(
  supabase: ServerSupabase,
  path: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<void> {
  const { error } = await supabase.storage
    .from(AUDIO_BUCKET)
    .upload(path, bytes, { contentType, upsert: false });
  if (error) throw new Error(`Audio upload failed: ${error.message}`);
}

export async function removeAudio(supabase: ServerSupabase, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  for (let index = 0; index < paths.length; index += 100) {
    const { error } = await supabase.storage
      .from(AUDIO_BUCKET)
      .remove(paths.slice(index, index + 100));
    if (error) throw new Error(`Audio deletion failed: ${error.message}`);
  }
}

/**
 * Signs with the caller's own client so storage RLS re-checks family membership.
 * Returns a path-to-URL map; missing objects are simply absent.
 */
export async function signAudioUrls(
  supabase: ServerSupabase,
  paths: (string | null)[],
): Promise<Map<string, string>> {
  const wanted = paths.filter((path): path is string => Boolean(path));
  const urls = new Map<string, string>();
  if (wanted.length === 0) return urls;
  const { data, error } = await supabase.storage
    .from(AUDIO_BUCKET)
    .createSignedUrls(wanted, SIGNED_URL_TTL_SECONDS);
  if (error) {
    console.error("Could not sign audio URLs:", error.message);
    return urls;
  }
  for (const item of data) {
    if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
  }
  return urls;
}
