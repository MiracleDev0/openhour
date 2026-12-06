import { cn } from "@/lib/cn";

/**
 * "Saved" beside a form's button after an in-place edit. The live region stays
 * mounted so screen readers announce the change.
 */
export function SavedNote({
  show,
  className,
}: {
  show: boolean;
  className?: string;
}) {
  return (
    <p
      role="status"
      className={cn("text-sm font-medium text-ledger", className)}
    >
      {show ? "Saved." : ""}
    </p>
  );
}
