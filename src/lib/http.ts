import "server-only";
import { z, ZodError } from "zod";
import { ConfigError } from "@/lib/env";
import { createClient, type ServerSupabase } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env.public";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly headers?: Record<string, string>,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export type ApiUser = { id: string; email: string | null };

/** Every route handler calls this itself; proxy.ts is not an authorisation layer. */
export async function requireApiUser(): Promise<{ supabase: ServerSupabase; user: ApiUser }> {
  if (!isSupabaseConfigured()) throw new ConfigError(["NEXT_PUBLIC_SUPABASE_URL"]);
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new HttpError(401, "Please sign in.");
  return { supabase, user: { id: data.user.id, email: data.user.email ?? null } };
}

/**
 * Rejects cross-site state-changing requests. Auth cookies are SameSite=Lax;
 * this is a second line of defence.
 */
export function assertSameOrigin(request: Request): void {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") throw new HttpError(403, "Cross-site request blocked.");

  const origin = request.headers.get("origin");
  if (!origin) return;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new HttpError(403, "Cross-site request blocked.");
  }
  if (originHost !== host) throw new HttpError(403, "Cross-site request blocked.");
}

export async function parseJson<S extends z.ZodType>(
  request: Request,
  schema: S,
): Promise<z.output<S>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new HttpError(400, "Request body must be JSON.");
  }
  return schema.parse(body);
}

export function parseUuid(value: string): string {
  const parsed = z.guid().safeParse(value);
  if (!parsed.success) throw new HttpError(404, "Not found.");
  return parsed.data;
}

export function errorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    return Response.json({ error: error.message }, { status: error.status, headers: error.headers });
  }
  if (error instanceof ZodError) {
    const first = error.issues[0];
    const field = first?.path.join(".");
    return Response.json(
      { error: first ? `${field ? `${field}: ` : ""}${first.message}` : "Invalid request." },
      { status: 400 },
    );
  }
  if (error instanceof ConfigError) {
    console.error(error.message);
    return Response.json({ error: "This feature is not configured yet." }, { status: 503 });
  }
  if (error instanceof Error && error.name === "SarvamError") {
    console.error(error.message);
    return Response.json(
      { error: "The language service could not process this. Please try again." },
      { status: 502 },
    );
  }
  console.error("Unhandled route error", error instanceof Error ? error.message : error);
  return Response.json({ error: "Something went wrong." }, { status: 500 });
}

/** Wraps a route handler with uniform error mapping. */
export function route<Args extends unknown[]>(handler: (...args: Args) => Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (error) {
      return errorResponse(error);
    }
  };
}
