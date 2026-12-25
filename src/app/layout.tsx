import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Sutra: stay close to family", template: "%s · Sutra" },
  description:
    "Voice letters in your family's own languages, gentle call reminders and shared memories.",
  manifest: "/manifest.json",
  appleWebApp: { capable: true, title: "Sutra", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#5b2a86",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const elder = cookieStore.get("sutra_elder")?.value === "1";

  return (
    <html lang="en" data-elder={elder ? "true" : undefined} suppressHydrationWarning>
      <body>
        {children}
        <Toaster position="top-center" richColors />
      </body>
    </html>
  );
}
