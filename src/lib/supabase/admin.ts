import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabasePublicEnv, requireServerEnv } from "@/lib/env";
import type { Database } from "./database.types";

/**
 * Service-role client. It bypasses RLS, so it is only for cron jobs, verified
 * webhooks and the health check. Never use it on behalf of a signed-in request.
 */
export function createAdminClient() {
  const { url } = getSupabasePublicEnv();
  const { SUPABASE_SERVICE_ROLE_KEY } = requireServerEnv("SUPABASE_SERVICE_ROLE_KEY");
  return createClient<Database>(url, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type AdminSupabase = ReturnType<typeof createAdminClient>;
