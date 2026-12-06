"use client";

import { useSyncExternalStore } from "react";
import { zoneCity } from "@/core/time";

const subscribe = () => () => {};
const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Times are always in the business's zone. If the customer's phone is set to a
 * different one, say so, so nobody turns up an hour late.
 */
export function TimeZoneNote({ zone }: { zone: string }) {
  // The server can't know the device's zone, so it renders the plain note.
  const device = useSyncExternalStore(subscribe, deviceZone, () => zone);
  return (
    <p className="text-xs text-ink-2">
      Times are in {zoneCity(zone)} time.
      {device !== zone ? (
        <span className="font-medium text-held">
          {" "}
          Your phone is set to {zoneCity(device)} time.
        </span>
      ) : null}
    </p>
  );
}
