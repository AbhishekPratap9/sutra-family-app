"use client";

import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { setFactResolved } from "@/app/dashboard/actions";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { FlagBadge } from "@/lib/flags";
import type { MemoryFactRow } from "@/lib/supabase/database.types";

export function MemoryCard({
  topics,
  starters,
  badges,
  facts,
}: {
  topics: string[];
  starters: string[];
  badges: FlagBadge[];
  facts: MemoryFactRow[];
}) {
  const [, startTransition] = useTransition();
  const [shown, toggle] = useOptimistic(facts, (current, id: string) =>
    current.map((fact) => (fact.id === id ? { ...fact, resolved: !fact.resolved } : fact)),
  );
  const open = shown.filter((fact) => !fact.resolved);
  const done = shown.filter((fact) => fact.resolved);

  function change(fact: MemoryFactRow) {
    startTransition(async () => {
      toggle(fact.id);
      const { error } = await setFactResolved(fact.id, !fact.resolved);
      if (error) toast.error(error);
    });
  }

  const factRow = (fact: MemoryFactRow) => (
    <li key={fact.id}>
      <label className="flex min-h-(--tap) cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          className="size-6 shrink-0 accent-primary"
          checked={fact.resolved}
          onChange={() => change(fact)}
        />
        <span className={fact.resolved ? "text-muted-foreground line-through" : ""}>
          {fact.fact_text}
          {fact.due_date ? (
            <span className="block text-xs text-muted-foreground">Due {fact.due_date}</span>
          ) : null}
        </span>
      </label>
    </li>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Remember</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {badges.length > 0 || topics.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {badges.map((badge) => (
              <Badge key={badge.label} variant={badge.variant}>
                {badge.label}
              </Badge>
            ))}
            {topics.map((topic) => (
              <Badge key={topic} variant="outline">
                {topic}
              </Badge>
            ))}
          </div>
        ) : null}

        {starters.length > 0 ? (
          <div>
            <h3 className="font-medium">For your next call</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {starters.map((starter) => (
                <li key={starter}>{starter}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {open.length > 0 ? <ul>{open.map(factRow)}</ul> : null}
        {done.length > 0 ? (
          <details>
            <summary className="min-h-(--tap) cursor-pointer py-2 text-sm">
              Done ({done.length})
            </summary>
            <ul>{done.map(factRow)}</ul>
          </details>
        ) : null}

        {shown.length === 0 && starters.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Send a voice letter or log a call, and the things worth remembering appear here.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
