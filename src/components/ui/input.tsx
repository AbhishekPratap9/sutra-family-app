import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const field =
  "min-h-(--tap) w-full rounded-md border border-input bg-card px-3 py-2 text-base disabled:opacity-50";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(field, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(field, "min-h-24", className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn(field, className)} {...props} />;
}
