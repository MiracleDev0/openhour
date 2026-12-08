"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { useChannel } from "./use-channel";

/**
 * On the booking page: when someone books, or a hold lapses, on one of the
 * days shown, refetch so taken times disappear while the customer is still
 * choosing. The event only says which dates changed.
 */
export function LiveTimes({
  businessId,
  dates,
}: {
  businessId: string;
  dates: string[];
}) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useChannel<{ dates: string[] }>(
    `availability-${businessId}`,
    "changed",
    (data) => {
      if (!data.dates?.some((d) => dates.includes(d))) return;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 250);
    },
  );
  return null;
}
