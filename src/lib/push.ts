import "server-only";
import { sendNotification } from "web-push";
import { publicEnv } from "@/lib/env.public";
import { ConfigError, requireServerEnv } from "@/lib/env";

/**
 * The browser supplies the endpoint and the server later POSTs to it, so only
 * known push services are accepted (prevents server-side request forgery).
 */
const PUSH_HOSTS = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "web.push.apple.com",
  ".push.apple.com",
  ".notify.windows.com",
];

export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) return false;
  return PUSH_HOSTS.some((host) =>
    host.startsWith(".") ? url.hostname.endsWith(host) : url.hostname === host,
  );
}

export function vapidDetails() {
  const publicKey = publicEnv.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!publicKey) throw new ConfigError(["NEXT_PUBLIC_VAPID_PUBLIC_KEY"]);
  const env = requireServerEnv("VAPID_PRIVATE_KEY", "VAPID_SUBJECT");
  return { subject: env.VAPID_SUBJECT, publicKey, privateKey: env.VAPID_PRIVATE_KEY };
}

export type PushTarget = { endpoint: string; p256dh: string; auth: string };
export type PushPayload = { title: string; body: string; memberId: string };
export type PushResult = "sent" | "gone" | "failed";

export async function sendPush(target: PushTarget, payload: PushPayload): Promise<PushResult> {
  if (!isAllowedPushEndpoint(target.endpoint)) return "gone";
  try {
    await sendNotification(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      JSON.stringify(payload),
      { vapidDetails: vapidDetails(), TTL: 12 * 60 * 60, timeout: 10_000 },
    );
    return "sent";
  } catch (error) {
    if (error instanceof ConfigError) throw error;
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) return "gone";
    console.error("Push failed:", status ?? (error as Error).message);
    return "failed";
  }
}
