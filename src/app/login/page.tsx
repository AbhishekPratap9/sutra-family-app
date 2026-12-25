import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { Card, CardContent } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/env.public";
import { safeNextPath } from "@/lib/safe-redirect";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next: rawNext, error } = await searchParams;
  const next = safeNextPath(rawNext);
  if (await getCurrentUser()) redirect(next);

  return (
    <main className="mx-auto max-w-md px-5 py-12">
      <Link href="/" className="text-sm font-medium text-primary">
        ← Sutra
      </Link>
      <h1 className="mt-4 text-2xl font-semibold">Sign in</h1>
      <p className="mt-2 text-muted-foreground">
        We will email you a link. No password needed.
      </p>
      <Card className="mt-6">
        <CardContent>
          {error ? (
            <p role="alert" className="mb-4 text-sm text-destructive">
              That sign-in link did not work. Please request a new one and open it in this browser.
            </p>
          ) : null}
          {isSupabaseConfigured() ? (
            <LoginForm next={next} />
          ) : (
            <p role="alert">Sign-in is not configured on this server yet.</p>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
