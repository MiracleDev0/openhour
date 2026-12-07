"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const left = (until: number) => Math.max(0, until - Date.now());

const clock = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * "We're holding 10:00 for you for 8:41." A quiet line, not a flashing
 * timer. Screen readers hear it once a minute, not every second. When the
 * hold runs out the page reloads to say so.
 */
export function HoldCountdown({
  expiresAt,
  time,
}: {
  expiresAt: string;
  /** The appointment time, like "10:00". */
  time: string;
}) {
  const until = new Date(expiresAt).getTime();
  const router = useRouter();
  const [ms, setMs] = useState(() => left(until));

  useEffect(() => {
    const id = setInterval(() => {
      const now = left(until);
      setMs(now);
      if (now === 0) {
        clearInterval(id);
        router.refresh();
      }
    }, 1000);
    return () => clearInterval(id);
  }, [until, router]);

  const minutes = Math.ceil(ms / 60_000);
  return (
    <p className="text-sm">
      <span aria-hidden suppressHydrationWarning>
        We&apos;re holding {time} for you for{" "}
        <span className="font-medium tabular">{clock(ms)}</span>.
      </span>
      <span className="sr-only" aria-live="polite" suppressHydrationWarning>
        We&apos;re holding {time} for you for{" "}
        {minutes === 1 ? "less than a minute" : `${minutes} minutes`}.
      </span>
    </p>
  );
}
