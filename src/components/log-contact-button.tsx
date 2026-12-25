"use client";

import { Check } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { logContact } from "@/app/dashboard/actions";
import { Button } from "@/components/ui/button";

export function LogContactButton({ memberId }: { memberId: string }) {
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant="ghost"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const { error } = await logContact(memberId);
          if (error) toast.error(error);
          else toast.success("Logged: you were in touch today.");
        })
      }
    >
      <Check aria-hidden />
      We spoke today
    </Button>
  );
}
