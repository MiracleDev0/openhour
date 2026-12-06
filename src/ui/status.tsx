import { cn } from "@/lib/cn";

const styles = {
  confirmed: "bg-ledger-tint text-ledger border-ledger/30",
  held: "bg-held-tint text-held border-held/50 border-dashed",
  cancelled: "bg-clay-tint text-clay border-clay/30",
  completed: "bg-rule-2 text-ink-2 border-rule",
  no_show: "bg-surface text-ink-2 border-ink-3 border-dashed",
  expired: "bg-surface text-ink-2 border-rule",
} as const;

const labels: Record<Status, string> = {
  confirmed: "Confirmed",
  held: "Held",
  cancelled: "Cancelled",
  completed: "Completed",
  no_show: "No-show",
  expired: "Expired",
};

export type Status = keyof typeof styles;

/** Status always carries a word and a line style, not colour alone. */
export function StatusTag({
  status,
  className,
}: {
  status: Status;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded-full border px-2 text-xs font-medium",
        styles[status],
        className,
      )}
    >
      {labels[status]}
    </span>
  );
}
