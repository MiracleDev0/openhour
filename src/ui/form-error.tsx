import { cn } from "@/lib/cn";

/** A problem with the whole form, announced to screen readers. */
export function FormError({
  message,
  className,
}: {
  message?: string;
  className?: string;
}) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className={cn(
        "rounded-sm border border-clay/30 bg-clay-tint px-3 py-2 text-sm text-clay",
        className,
      )}
    >
      {message}
    </p>
  );
}
