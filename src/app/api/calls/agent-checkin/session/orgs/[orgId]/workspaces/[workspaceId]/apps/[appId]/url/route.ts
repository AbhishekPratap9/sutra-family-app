import { voiceAgentConfig } from "@/lib/checkin";
import { requireServerEnv } from "@/lib/env";
import { HttpError, requireApiUser, route } from "@/lib/http";
import { enforceRateLimit } from "@/lib/security/rate-limit";

const UPSTREAM = "https://apps.sarvam.ai/api/app-runtime";

type Context = { params: Promise<{ orgId: string; workspaceId: string; appId: string }> };

/**
 * Key-holding proxy for sarvam-conv-ai-sdk. The browser points the SDK's
 * `baseUrl` here, and receives a time-limited signed WebSocket URL; the API key
 * never leaves the server. Only the configured agent can be requested.
 */
export const GET = route(async (request: Request, context: Context) => {
  const { user } = await requireApiUser();
  const config = voiceAgentConfig();
  const { orgId, workspaceId, appId } = await context.params;
  if (
    !config ||
    orgId !== config.orgId ||
    workspaceId !== config.workspaceId ||
    appId !== config.appId
  ) {
    throw new HttpError(404, "Voice agent not found.");
  }
  await enforceRateLimit("agentSession", user.id);
  const { SARVAM_API_KEY } = requireServerEnv("SARVAM_API_KEY");

  const incoming = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const name of ["interaction_type", "version"]) {
    const value = incoming.get(name);
    if (value && /^[A-Za-z0-9_-]{1,20}$/.test(value)) query.set(name, value);
  }

  const path = [orgId, workspaceId, appId].map(encodeURIComponent);
  const response = await fetch(
    `${UPSTREAM}/orgs/${path[0]}/workspaces/${path[1]}/apps/${path[2]}/url?${query}`,
    {
      headers: { "X-API-Key": SARVAM_API_KEY },
      signal: AbortSignal.timeout(30_000),
      cache: "no-store",
    },
  );
  if (!response.ok) {
    console.error(`Sarvam agent session failed (${response.status})`);
    throw new HttpError(502, "The voice agent is unavailable.");
  }
  const data = (await response.json()) as { url?: unknown; reference_id?: unknown };
  if (typeof data.url !== "string" || typeof data.reference_id !== "string") {
    throw new HttpError(502, "The voice agent is unavailable.");
  }
  return Response.json(
    { url: data.url, reference_id: data.reference_id },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
