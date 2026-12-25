import { BellRing, Languages, NotebookPen, Video } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";
import { ElderModeToggle } from "@/components/elder-mode-toggle";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth";

const FEATURES = [
  {
    icon: Languages,
    title: "Voice letters that translate",
    body: "Speak in your own words. Your family hears it in their language.",
  },
  {
    icon: NotebookPen,
    title: "Remember what matters",
    body: "Check-ups, plans and worries become gentle reminders and conversation starters.",
  },
  { icon: Video, title: "Family calls", body: "One-to-one or group audio and video in the browser." },
  {
    icon: BellRing,
    title: "A nudge at the right time",
    body: "Reminders that respect quiet hours across time zones.",
  },
];

export default async function HomePage() {
  const [session, cookieStore] = await Promise.all([getCurrentUser(), cookies()]);
  const demoPath = "/dashboard?demo=1";

  return (
    <main className="mx-auto max-w-2xl px-5 py-10">
      <div className="flex items-center justify-between gap-3">
        <p className="text-lg font-semibold text-primary">Sutra</p>
        <ElderModeToggle initial={cookieStore.get("sutra_elder")?.value === "1"} />
      </div>
      <h1 className="mt-10 text-4xl font-semibold leading-tight">
        The thread that keeps your family close.
      </h1>
      <p className="mt-4 text-lg text-muted-foreground">
        Across cities, shifts and languages, stay in each other&apos;s everyday lives.
      </p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Link
          className={buttonVariants({ size: "lg" })}
          href={session ? demoPath : `/login?next=${encodeURIComponent(demoPath)}`}
        >
          Try the demo family
        </Link>
        <Link
          className={buttonVariants({ variant: "outline", size: "lg" })}
          href={session ? "/dashboard" : "/login"}
        >
          {session ? "Open my family" : "Sign in"}
        </Link>
      </div>
      <ul className="mt-10 grid gap-3 sm:grid-cols-2">
        {FEATURES.map(({ icon: Icon, title, body }) => (
          <li key={title}>
            <Card className="h-full">
              <CardContent>
                <Icon className="size-6 text-accent" aria-hidden />
                <h2 className="mt-3 font-semibold">{title}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{body}</p>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </main>
  );
}
