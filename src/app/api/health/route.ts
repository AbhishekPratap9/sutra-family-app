import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Reports status only. Errors are logged server-side and never echoed. */
export async function GET() {
  try {
    // A real GET, not HEAD: supabase-js reports no error for a HEAD 404, which
    // would hide a missing table.
    const { error } = await createAdminClient().from("families").select("id").limit(1);
    if (error) throw new Error(error.message || "database query failed");
    return Response.json({ status: "ok", db: "connected" });
  } catch (error) {
    console.error("Health check failed:", error instanceof Error ? error.message : error);
    return Response.json({ status: "degraded", db: "unavailable" }, { status: 503 });
  }
}
