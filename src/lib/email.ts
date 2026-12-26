import "server-only";
import { createTransport } from "nodemailer";
import { getServerEnv } from "@/lib/env";

export function isEmailConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
}

/** Plain-text mail over SMTP, so any provider works. */
export async function sendEmail(message: { to: string; subject: string; text: string }): Promise<void> {
  const env = getServerEnv();
  const port = Number(env.SMTP_PORT ?? 587);
  const transport = createTransport({
    host: env.SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  await transport.sendMail({ from: env.EMAIL_FROM ?? env.SMTP_USER, ...message });
}
