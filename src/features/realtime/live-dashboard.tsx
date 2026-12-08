"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useChannel } from "./use-channel";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Keeps the dashboard current. Any booking change refetches the page through
 * the server; a new booking also gets a two-second outline and one quiet
 * message. Coming back to the tab refetches too, in case events were missed.
 */
export function LiveDashboard({ businessId }: { businessId: string }) {
  const router = useRouter();
  const [fresh, setFresh] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Several changes close together refetch once.
  const refetch = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => router.refresh(), 250);
  };

  useChannel<{ bookingId: string; change: "new" | "updated" }>(
    `private-business-${businessId}`,
    "booking",
    ({ bookingId, change }) => {
      refetch();
      if (change === "new" && UUID.test(bookingId)) {
        setFresh(bookingId);
        setMessage("A new booking just came in.");
      }
    },
  );

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [router]);

  useEffect(() => {
    if (!fresh) return;
    const t = setTimeout(() => setFresh(null), 2500);
    return () => clearTimeout(t);
  }, [fresh]);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(""), 5000);
    return () => clearTimeout(t);
  }, [message]);

  return (
    <>
      {fresh ? (
        <style>{`[data-booking-id="${fresh}"]{outline:2px solid var(--color-ledger);outline-offset:2px}`}</style>
      ) : null}
      <div
        role="status"
        className={
          message
            ? "fixed right-4 bottom-4 z-30 animate-fade-in rounded-md bg-ink px-4 py-3 text-sm text-paper shadow-float"
            : "sr-only"
        }
      >
        {message}
      </div>
    </>
  );
}
