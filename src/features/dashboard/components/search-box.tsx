"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";

/**
 * Search by customer name. It's a plain GET form, so it works before the
 * page's script loads; emptying the box after a search brings the full
 * list straight back.
 */
export function SearchBox({
  id,
  action,
  query,
  keep,
  clearHref,
  className,
}: {
  id: string;
  action: string;
  /** The search now showing. */
  query: string;
  /** Filters to carry over, e.g. the view. */
  keep?: Record<string, string | undefined>;
  /** The list without the search. */
  clearHref: string;
  className?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <form
      action={action}
      role="search"
      className={className ?? "flex max-w-md gap-2"}
      aria-busy={pending || undefined}
    >
      {Object.entries(keep ?? {}).map(([name, value]) =>
        value ? (
          <input key={name} type="hidden" name={name} value={value} />
        ) : null,
      )}
      <label htmlFor={id} className="sr-only">
        Search by name
      </label>
      <Input
        id={id}
        type="search"
        name="q"
        defaultValue={query}
        placeholder="Customer name"
        autoComplete="off"
        data-shortcut="search"
        aria-keyshortcuts="/"
        onChange={(e) => {
          if (query && !e.currentTarget.value.trim())
            startTransition(() => router.replace(clearHref));
        }}
      />
      <Button type="submit" variant="secondary">
        Search
      </Button>
    </form>
  );
}
