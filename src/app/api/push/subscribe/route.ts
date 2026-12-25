import { z } from "zod";
import { assertSameOrigin, HttpError, parseJson, requireApiUser, route } from "@/lib/http";
import { isAllowedPushEndpoint } from "@/lib/push";

const base64url = z.string().regex(/^[A-Za-z0-9_-]+={0,2}$/);
const endpoint = z.string().max(2000).refine(isAllowedPushEndpoint, "Unsupported push service.");

const subscribeSchema = z.object({
  endpoint,
  keys: z.object({ p256dh: base64url.max(200), auth: base64url.max(100) }),
});

export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const { supabase, user } = await requireApiUser();
  const subscription = await parseJson(request, subscribeSchema);

  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      user_id: user.id,
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
      user_agent: request.headers.get("user-agent")?.slice(0, 300) ?? null,
    },
    { onConflict: "endpoint" },
  );
  if (error) {
    // RLS: this browser's endpoint is still registered to another account.
    if (error.code === "42501") {
      throw new HttpError(409, "This device is registered to another account.");
    }
    throw new Error(`Could not save the subscription: ${error.message}`);
  }
  return Response.json({ ok: true }, { status: 201 });
});

export const DELETE = route(async (request: Request) => {
  assertSameOrigin(request);
  const { supabase, user } = await requireApiUser();
  const body = await parseJson(request, z.object({ endpoint: z.string().max(2000) }));
  const { error } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", body.endpoint)
    .eq("user_id", user.id);
  if (error) throw new Error(`Could not remove the subscription: ${error.message}`);
  return Response.json({ ok: true });
});
