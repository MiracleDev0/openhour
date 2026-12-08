"use client";

import { useSyncExternalStore } from "react";
import { instantToWallClock, type PlainDate } from "@/core/time";

// One clock for the page, ticking every 30 seconds.
let now = Date.now();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!timer)
    timer = setInterval(() => {
      now = Date.now();
      listeners.forEach((l) => l());
    }, 30_000);
  return () => {
    listeners.delete(listener);
    if (!listeners.size && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}
const getSnapshot = () => now;
// Nothing on the server: the line appears once the page is in the browser.
const getServerSnapshot = () => null;

/** A clay line across the diary at the current time, on today only. */
export function NowLine({
  day,
  zone,
  rangeStart,
  rangeEnd,
  pxPerMinute,
}: {
  day: PlainDate;
  zone: string;
  rangeStart: number;
  rangeEnd: number;
  pxPerMinute: number;
}) {
  const at = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  if (at === null) return null;
  const wall = instantToWallClock(new Date(at), zone);
  if (wall.date !== day || wall.minutes < rangeStart || wall.minutes > rangeEnd)
    return null;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-clay"
      style={{ top: (wall.minutes - rangeStart) * pxPerMinute }}
    >
      <span className="absolute -top-1.5 -left-1 size-2.5 rounded-full bg-clay" />
    </div>
  );
}
