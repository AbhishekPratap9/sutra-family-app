import { requireServerEnv } from "@/lib/env";
import { errorResponse } from "@/lib/http";
import { dispatchNudges } from "@/lib/nudges";
import { bearerToken, secretMatches } from "@/lib/security/secrets";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const { CRON_SECRET } = requireServerEnv("CRON_SECRET");
    if (!secretMatches(bearerToken(request), CRON_SECRET)) {
      return Response.json({ error: "Unauthorized." }, { status: 401 });
    }
    return Response.json(await dispatchNudges(createAdminClient()));
  } catch (error) {
    return errorResponse(error);
  }
}
