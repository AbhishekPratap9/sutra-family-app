import "server-only";
import { SarvamAIClient } from "sarvamai";
import { requireServerEnv } from "@/lib/env";

export const SARVAM_BASE_URL = "https://api.sarvam.ai";
export const SARVAM_TIMEOUT_MS = 30_000;
export const PRISM_TIMEOUT_MS = 60_000;

export type SarvamErrorCode =
  | "timeout"
  | "network"
  | "auth"
  | "quota"
  | "rate_limited"
  | "invalid_request"
  | "upstream"
  | "bad_response";

/**
 * Carries only the endpoint, status and Sarvam's error code. Request bodies and
 * transcripts are never put into errors or logs.
 */
export class SarvamError extends Error {
  constructor(
    readonly code: SarvamErrorCode,
    readonly endpoint: string,
    readonly status?: number,
    detail?: string,
  ) {
    super(`Sarvam ${endpoint} failed: ${code}${status ? ` (${status})` : ""}${detail ? ` ${detail}` : ""}`);
    this.name = "SarvamError";
  }
}

export function errorCodeForStatus(status: number): SarvamErrorCode {
  if (status === 401 || status === 403) return "auth";
  if (status === 402) return "quota";
  if (status === 429) return "rate_limited";
  if (status >= 400 && status < 500) return "invalid_request";
  return "upstream";
}

export async function sarvamFetch(
  endpoint: string,
  init: { body: FormData | Record<string, unknown>; timeoutMs?: number },
): Promise<unknown> {
  const { SARVAM_API_KEY } = requireServerEnv("SARVAM_API_KEY");
  const isForm = init.body instanceof FormData;

  let response: Response;
  try {
    response = await fetch(`${SARVAM_BASE_URL}${endpoint}`, {
      method: "POST",
      headers: {
        "api-subscription-key": SARVAM_API_KEY,
        ...(isForm ? {} : { "Content-Type": "application/json" }),
      },
      body: isForm ? (init.body as FormData) : JSON.stringify(init.body),
      signal: AbortSignal.timeout(init.timeoutMs ?? SARVAM_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    const timedOut =
      error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new SarvamError(timedOut ? "timeout" : "network", endpoint);
  }

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      error?: { code?: unknown };
    } | null;
    const code = typeof payload?.error?.code === "string" ? payload.error.code : undefined;
    throw new SarvamError(errorCodeForStatus(response.status), endpoint, response.status, code);
  }

  try {
    return await response.json();
  } catch {
    throw new SarvamError("bad_response", endpoint, response.status);
  }
}

export function getSarvamClient(): SarvamAIClient {
  const { SARVAM_API_KEY } = requireServerEnv("SARVAM_API_KEY");
  return new SarvamAIClient({ apiSubscriptionKey: SARVAM_API_KEY });
}
