import type { Metadata } from "next";
import { GuestCall } from "@/components/guest-call";

export const metadata: Metadata = { title: "Join the call", robots: { index: false } };

export default function JoinPage() {
  return (
    <main className="mx-auto max-w-md space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Voice call on Sutra</h1>
      <GuestCall />
    </main>
  );
}
