"use client";

import Pusher from "pusher-js";
import { useEffect, useRef } from "react";

let instance: Pusher | null = null;

/** One connection per tab, made on first use; null without keys (CI). */
function connection(): Pusher | null {
  const key = process.env.NEXT_PUBLIC_PUSHER_KEY;
  const cluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER;
  if (!key || !cluster) return null;
  instance ??= new Pusher(key, {
    cluster,
    channelAuthorization: { endpoint: "/api/pusher/auth", transport: "ajax" },
  });
  return instance;
}

/** Calls `onEvent` for each `event` on `channel` while the component is mounted. */
export function useChannel<T>(
  channel: string,
  event: string,
  onEvent: (data: T) => void,
) {
  // The latest handler, without resubscribing when it changes.
  const handler = useRef(onEvent);
  useEffect(() => {
    handler.current = onEvent;
  });

  useEffect(() => {
    const p = connection();
    if (!p) return;
    const ch = p.subscribe(channel);
    const listener = (data: T) => handler.current(data);
    ch.bind(event, listener);
    return () => {
      ch.unbind(event, listener);
      p.unsubscribe(channel);
    };
  }, [channel, event]);
}
