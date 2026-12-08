"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/ui/dialog";

const KEYS: [string, string][] = [
  ["T", "Today"],
  ["J", "Next day"],
  ["K", "Previous day"],
  ["?", "Show these shortcuts"],
];

/** Typing in a field, or using a modifier, is never a shortcut. */
function isTyping(event: KeyboardEvent) {
  const el = event.target as HTMLElement | null;
  return (
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    !!el?.closest("input, textarea, select, [contenteditable='true']")
  );
}

/** T, J, K and ? on the day view. */
export function DayShortcuts({
  todayHref,
  nextHref,
  prevHref,
}: {
  todayHref: string;
  nextHref: string;
  prevHref: string;
}) {
  const router = useRouter();
  const [help, setHelp] = useState(false);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (isTyping(event) || event.defaultPrevented) return;
      const go = (href: string) => {
        event.preventDefault();
        router.push(href, { scroll: false });
      };
      switch (event.key) {
        case "t":
        case "T":
          return go(todayHref);
        case "j":
        case "J":
          return go(nextHref);
        case "k":
        case "K":
          return go(prevHref);
        case "?":
          event.preventDefault();
          setHelp((h) => !h);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, todayHref, nextHref, prevHref]);

  return (
    <Dialog open={help} onOpenChange={setHelp}>
      <DialogContent>
        <DialogTitle>Keyboard shortcuts</DialogTitle>
        <DialogDescription>On the day view.</DialogDescription>
        <dl className="mt-4 divide-y divide-rule-2">
          {KEYS.map(([key, what]) => (
            <div key={key} className="flex items-center justify-between py-2">
              <dt className="text-sm">{what}</dt>
              <dd>
                <kbd className="rounded-sm border border-rule bg-paper px-2 py-0.5 font-mono text-xs">
                  {key}
                </kbd>
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
