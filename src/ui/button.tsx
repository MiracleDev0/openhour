import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-sm font-medium whitespace-nowrap transition-colors duration-150 ease-out disabled:pointer-events-none disabled:opacity-50 aria-busy:cursor-progress",
  {
    variants: {
      variant: {
        // Ink, not the accent: the accent is reserved for meaning.
        primary: "bg-ink text-paper hover:bg-ink/85",
        secondary:
          "border border-rule bg-surface text-ink hover:border-ink-3 hover:bg-paper",
        ghost: "text-ink-2 hover:bg-rule-2 hover:text-ink",
        destructive: "bg-clay text-white hover:bg-clay/90",
        link: "h-auto px-0 text-ink underline decoration-rule underline-offset-4 hover:decoration-ink",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-9 px-4 text-sm",
        // 44px touch target for the public booking page.
        lg: "h-11 px-5 text-base",
      },
    },
    compoundVariants: [{ variant: "link", className: "h-auto px-0" }],
    defaultVariants: { variant: "primary", size: "md" },
  },
);

/** A small turning ring in the current text colour. Still if motion is reduced. */
export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-3.5 shrink-0 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin",
        className,
      )}
    />
  );
}

export type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /** Waiting on the server: shows a spinner and can't be pressed again. */
    pending?: boolean;
  };

export function Button({
  className,
  variant,
  size,
  asChild,
  type,
  pending,
  disabled,
  children,
  ...props
}: ButtonProps) {
  if (asChild)
    return (
      <Slot.Root
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      >
        {children}
      </Slot.Root>
    );
  return (
    <button
      type={type ?? "button"}
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      {...props}
    >
      {pending ? <Spinner /> : null}
      {children}
    </button>
  );
}
