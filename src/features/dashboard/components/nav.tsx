"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { LinkPending } from "@/ui/link-pending";
import { useCloseMenuOnNavigate } from "./mobile-menu";

export type NavItem = { href: string; label: string; shortcut?: string };

/** Main navigation; marks the current page for screen readers too. */
export function DashboardNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  useCloseMenuOnNavigate(pathname);
  return (
    <nav aria-label="Main">
      <ul className="flex flex-col gap-1">
        {items.map((item) => {
          const current =
            item.href === "/dashboard"
              ? pathname === "/dashboard"
              : pathname.startsWith(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={current ? "page" : undefined}
                aria-keyshortcuts={item.shortcut}
                className={cn(
                  "flex h-9 items-center rounded-sm px-3 text-sm whitespace-nowrap text-paper/75 transition-colors duration-150 hover:bg-paper/10 hover:text-paper focus-visible:outline-paper",
                  current && "bg-paper/10 font-medium text-paper",
                )}
              >
                {item.label}
                <LinkPending className="ml-2" />
                {item.shortcut ? (
                  <kbd
                    aria-hidden
                    className="ml-auto hidden pl-3 font-mono text-xs text-paper/60 lg:inline"
                  >
                    {item.shortcut}
                  </kbd>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
