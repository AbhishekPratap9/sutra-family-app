import { cookies } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";
import { signOut } from "@/app/dashboard/actions";
import { ElderModeToggle } from "@/components/elder-mode-toggle";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  await requireUser();
  const cookieStore = await cookies();

  return (
    <div className="mx-auto max-w-2xl px-4 pb-16">
      <header className="flex flex-wrap items-center justify-between gap-2 py-4">
        <Link href="/dashboard" className="text-xl font-semibold text-primary">
          Sutra
        </Link>
        <nav className="flex flex-wrap items-center gap-2">
          <Link href="/dashboard/checkin" className={buttonVariants({ variant: "ghost" })}>
            Check-in
          </Link>
          <Link href="/dashboard/settings" className={buttonVariants({ variant: "ghost" })}>
            Settings
          </Link>
          <ElderModeToggle initial={cookieStore.get("sutra_elder")?.value === "1"} />
          <form action={signOut}>
            <Button type="submit" variant="ghost">
              Sign out
            </Button>
          </form>
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
}
