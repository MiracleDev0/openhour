"use client";

import { Dialog as D } from "radix-ui";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

/**
 * A panel on the right for one booking. It's opened by the URL (?booking=),
 * so it survives a refresh and Back closes it; Escape and the close button
 * go back to the day.
 */
export function BookingSheet({
  closeHref,
  title,
  children,
}: {
  closeHref: string;
  title: string;
  children: ReactNode;
}) {
  const router = useRouter();
  return (
    <D.Root
      open
      onOpenChange={(open) => {
        if (!open) router.push(closeHref, { scroll: false });
      }}
    >
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-ink/20 data-[state=open]:animate-fade-in" />
        <D.Content
          aria-describedby={undefined}
          className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-rule bg-paper shadow-float data-[state=open]:animate-fade-in"
        >
          <div className="flex items-start justify-between gap-4 border-b border-rule px-5 py-4">
            <D.Title className="font-display text-2xl leading-tight">
              {title}
            </D.Title>
            <D.Close className="-mr-2 h-9 rounded-sm px-2 text-sm text-ink-2 hover:text-ink">
              Close
            </D.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
