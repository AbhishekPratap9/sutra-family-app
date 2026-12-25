import { Mic, Video } from "lucide-react";
import Link from "next/link";
import { LogContactButton } from "@/components/log-contact-button";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { cadenceStatus } from "@/lib/cadence";
import { languageName } from "@/lib/languages";
import type { FamilyMemberRow } from "@/lib/supabase/database.types";

export function MemberCard({
  member,
  starter,
  openFacts,
}: {
  member: FamilyMemberRow;
  starter?: string;
  openFacts: number;
}) {
  const status = cadenceStatus(member);
  const lastContact =
    status.daysSinceContact === null
      ? "No contact logged yet"
      : status.daysSinceContact === 0
        ? "In touch today"
        : `Last in touch ${status.daysSinceContact} day${status.daysSinceContact === 1 ? "" : "s"} ago`;

  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold">
              <Link href={`/dashboard/family/${member.id}`}>{member.display_name}</Link>
            </h3>
            <p className="text-sm text-muted-foreground">
              {member.relation_label} · {languageName(member.preferred_lang)}
            </p>
          </div>
          {status.overdue ? (
            <Badge variant="warning">Overdue</Badge>
          ) : (
            <Badge>Due in {status.dueInDays}d</Badge>
          )}
        </div>
        <Progress
          value={status.progress * 100}
          label={`Time since last contact with ${member.display_name}`}
          indicatorClassName={status.overdue ? "bg-accent" : "bg-success"}
        />
        <p className="text-sm">
          {lastContact} · every {member.cadence_days} days
          {openFacts > 0 ? ` · ${openFacts} to follow up` : ""}
        </p>
        {starter ? (
          <p className="rounded-md bg-muted p-3 text-sm">
            <span className="font-medium">Ask: </span>
            {starter}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Link className={buttonVariants()} href={`/dashboard/family/${member.id}`}>
            <Mic aria-hidden />
            Voice letter
          </Link>
          <Link className={buttonVariants({ variant: "outline" })} href={`/dashboard/call/${member.id}`}>
            <Video aria-hidden />
            Call
          </Link>
          <LogContactButton memberId={member.id} />
        </div>
      </CardContent>
    </Card>
  );
}
