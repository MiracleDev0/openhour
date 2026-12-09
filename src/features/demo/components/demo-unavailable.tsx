"use client";

import { useSearchParams } from "next/navigation";

/** After a demo sign-in that failed: the demo is being rebuilt. */
export function DemoUnavailable() {
  const params = useSearchParams();
  if (params.get("demo") !== "unavailable") return null;
  return (
    <p
      role="alert"
      className="mt-4 rounded-sm border border-held/40 bg-held-tint px-3 py-2 text-sm"
    >
      The demo is being refreshed. Try again in a minute.
    </p>
  );
}
