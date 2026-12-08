import Link from "next/link";
import { cn } from "@/lib/cn";

/** A row of links that filter a page; the current one is marked. */
export function FilterLinks({
  label,
  options,
}: {
  label: string;
  options: { key: string; label: string; href: string; current: boolean }[];
}) {
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap gap-2">
        {options.map((o) => (
          <li key={o.key}>
            <Link
              href={o.href}
              aria-current={o.current ? "page" : undefined}
              className={cn(
                "inline-flex h-9 items-center rounded-full border px-4 text-sm transition-colors duration-150",
                o.current
                  ? "border-ink bg-ink text-paper"
                  : "border-rule bg-surface hover:border-ink-3",
              )}
            >
              {o.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** "Previous page" / "Next page" for long lists. */
export function Pager({
  prevHref,
  nextHref,
}: {
  prevHref: string | null;
  nextHref: string | null;
}) {
  if (!prevHref && !nextHref) return null;
  const link =
    "inline-flex h-8 items-center rounded-sm border border-rule bg-surface px-3 text-xs font-medium hover:border-ink-3";
  return (
    <nav aria-label="Pages" className="mt-4 flex justify-between gap-2">
      {prevHref ? (
        <Link href={prevHref} className={link}>
          ← Previous page
        </Link>
      ) : (
        <span />
      )}
      {nextHref ? (
        <Link href={nextHref} className={link}>
          Next page →
        </Link>
      ) : null}
    </nav>
  );
}
