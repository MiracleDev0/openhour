import type { ComponentProps, ReactNode } from "react";
import { useId } from "react";
import { cn } from "@/lib/cn";

export const controlClass =
  "block h-11 w-full rounded-sm border border-rule bg-surface px-3 text-base text-ink sm:h-9 sm:text-sm transition-colors duration-150 placeholder:text-ink-3 hover:border-ink-3 focus-visible:border-ink focus-visible:outline-offset-0 disabled:bg-rule-2 disabled:text-ink-2 aria-invalid:border-clay";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(controlClass, className)} {...props} />;
}

export function Label({ className, ...props }: ComponentProps<"label">) {
  return (
    <label
      className={cn("block text-xs font-medium text-ink", className)}
      {...props}
    />
  );
}

type FieldProps = {
  label: string;
  /** Says how to fix the problem, not just that there is one. */
  error?: string;
  hint?: ReactNode;
  className?: string;
  children: (props: {
    id: string;
    "aria-invalid": boolean | undefined;
    "aria-describedby": string | undefined;
  }) => ReactNode;
};

/** Label, control, hint and error wired together for screen readers. */
export function Field({ label, error, hint, className, children }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy,
      })}
      {error ? (
        <p id={errorId} className="text-xs text-clay">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs text-ink-2">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
