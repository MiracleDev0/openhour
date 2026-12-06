import Link from "next/link";
import type { ReactNode } from "react";

/** Title row for a dashboard page, with an optional way back and an action. */
export function PageHeader({
  title,
  description,
  back,
  action,
}: {
  title: string;
  description?: ReactNode;
  back?: { href: string; label: string };
  action?: ReactNode;
}) {
  return (
    <header className="mb-8 border-b border-rule pb-4">
      {back ? (
        <Link
          href={back.href}
          className="mb-3 inline-flex h-8 items-center text-sm text-ink-2 underline decoration-rule underline-offset-4 hover:text-ink hover:decoration-ink"
        >
          <span aria-hidden>←&nbsp;</span>
          {back.label}
        </Link>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-display break-words sm:text-display-lg">
            {title}
          </h1>
          {description ? (
            <p className="mt-1 text-sm text-ink-2">{description}</p>
          ) : null}
        </div>
        {action}
      </div>
    </header>
  );
}

export function PageSkeleton() {
  return (
    <div aria-hidden className="max-w-3xl space-y-6">
      <div className="h-12 w-64 max-w-full rounded-sm bg-rule-2" />
      <div className="h-40 rounded-md bg-rule-2" />
      <div className="h-40 rounded-md bg-rule-2" />
    </div>
  );
}
