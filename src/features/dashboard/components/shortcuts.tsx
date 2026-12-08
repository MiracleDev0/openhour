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
  ["C", "Calendar"],
  ["B", "Bookings"],
  ["N", "New booking"],
  ["J", "Next day or week"],
  ["K", "Previous day or week"],
  ["/", "Search bookings"],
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

/** Pages mark their own targets: data-shortcut="next" | "prev" | "search". */
const marked = (name: string) =>
  document.querySelector<HTMLElement>(`[data-shortcut="${name}"]`);

/** Dashboard-wide keyboard shortcuts, with ? for the list. */
export function Shortcuts() {
  const router = useRouter();
  const [help, setHelp] = useState(false);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (isTyping(event) || event.defaultPrevented) return;
      // While a panel or dialog is open, only Escape and its own keys apply.
      if (document.querySelector('[role="dialog"]') && event.key !== "?")
        return;
      const go = (href: string) => {
        event.preventDefault();
        router.push(href);
      };
      const press = (name: string) => {
        const el = marked(name);
        if (!el) return;
        event.preventDefault();
        if (name === "search") el.focus();
        else el.click();
      };
      switch (event.key.toLowerCase()) {
        case "t":
          return go("/dashboard");
        case "c":
          return go("/dashboard/calendar");
        case "b":
          return go("/dashboard/bookings");
        case "n":
          // The page's own button knows its day; otherwise start fresh.
          if (marked("new")) return press("new");
          return go("/dashboard/new");
        case "j":
          return press("next");
        case "k":
          return press("prev");
        case "/":
          return press("search");
        case "?":
          event.preventDefault();
          setHelp((h) => !h);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  return (
    <Dialog open={help} onOpenChange={setHelp}>
      <DialogContent>
        <DialogTitle>Keyboard shortcuts</DialogTitle>
        <DialogDescription>Anywhere on the dashboard.</DialogDescription>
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
