"use client";

import { useLinkStatus } from "next/link";
import { Spinner } from "./button";

/**
 * Put inside a <Link>: a spinner while its page is on the way, for links that
 * can take a moment (a page that wasn't prefetched, on a slow connection).
 */
export function LinkPending({ className }: { className?: string }) {
  const { pending } = useLinkStatus();
  return pending ? <Spinner className={className} /> : null;
}
