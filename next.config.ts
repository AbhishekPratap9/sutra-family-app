import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

function hostOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).host;
  } catch {
    return null;
  }
}

const supabaseHost = hostOf(process.env.NEXT_PUBLIC_SUPABASE_URL);
const livekitHost = hostOf(process.env.NEXT_PUBLIC_LIVEKIT_URL ?? process.env.LIVEKIT_URL);
const captionWorkerHost = hostOf(process.env.NEXT_PUBLIC_CAPTION_WORKER_URL);

// The CSP is fixed at build time, so the Supabase and LiveKit hosts must be set
// in the environment that runs `next build`.
const supabaseSources = supabaseHost ? [`https://${supabaseHost}`, `wss://${supabaseHost}`] : [];
const livekitSources = livekitHost
  ? [
      `wss://${livekitHost}`,
      `https://${livekitHost}`,
      // LiveKit Cloud redirects clients to regional subdomains.
      ...(livekitHost.endsWith(".livekit.cloud")
        ? ["wss://*.livekit.cloud", "https://*.livekit.cloud"]
        : []),
    ]
  : [];
const captionSources = captionWorkerHost
  ? [`https://${captionWorkerHost}`, `wss://${captionWorkerHost}`]
  : [];

// The Voice Agent SDK loads its audio worklet from a blob and streams to Sarvam.
const voiceAgent = Boolean(process.env.SARVAM_AGENT_APP_ID);
const agentSources = voiceAgent ? ["https://apps.sarvam.ai", "wss://apps.sarvam.ai"] : [];
const agentScripts = voiceAgent ? " blob: data:" : "";

const csp = [
  "default-src 'self'",
  // Next.js App Router emits inline bootstrap scripts; dev mode also needs eval.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}${agentScripts}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabaseSources.join(" ")}`,
  `media-src 'self' blob: mediastream: ${supabaseSources.join(" ")}`,
  "font-src 'self' data:",
  `connect-src 'self' ${[...supabaseSources, ...livekitSources, ...captionSources, ...agentSources].join(" ")}${
    isDev ? " ws:" : ""
  }`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
]
  .map((directive) => directive.trim())
  .join("; ");

const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(self), notifications=(self)",
  },
  { key: "Content-Security-Policy", value: csp },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  images: {
    remotePatterns: supabaseHost ? [{ protocol: "https", hostname: supabaseHost }] : [],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
    ];
  },
};

export default nextConfig;
