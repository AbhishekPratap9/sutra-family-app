import type { Metadata } from "next";
import Link from "next/link";
import { AddMember } from "@/components/add-member";
import { Card, CardContent } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { listFamilyOverview } from "@/lib/family";

export const metadata: Metadata = { title: "Add family member" };

export default async function NewMemberPage() {
  const { supabase } = await requireUser("/dashboard/family/new");
  const { families } = await listFamilyOverview(supabase);

  return (
    <div className="space-y-4">
      <Link href="/dashboard" className="text-sm font-medium text-primary">
        ← My family
      </Link>
      <h1 className="text-2xl font-semibold">Add family member</h1>
      <Card>
        <CardContent>
          <AddMember families={families} />
        </CardContent>
      </Card>
    </div>
  );
}
