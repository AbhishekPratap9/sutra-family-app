import { cn } from "@/lib/utils";

export function Progress({
  value,
  label,
  indicatorClassName,
}: {
  /** 0 to 100. */
  value: number;
  label: string;
  indicatorClassName?: string;
}) {
  const clamped = Math.round(Math.min(100, Math.max(0, value)));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
      className="h-2.5 w-full overflow-hidden rounded-full border bg-muted"
    >
      <div
        className={cn("h-full rounded-full bg-primary transition-all", indicatorClassName)}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
