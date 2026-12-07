"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const EVERY_MS = 3000;
const TRIES = 20;

/**
 * Shown when the customer comes back from paying. Asks the server to check
 * with Paystack until the booking is settled, then the page re-renders.
 */
export function ConfirmingPayment({
  check,
}: {
  check: () => Promise<{ settled: boolean }>;
}) {
  const router = useRouter();
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    let tries = 0;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      tries += 1;
      const { settled } = await check().catch(() => ({ settled: false }));
      if (stopped) return;
      if (settled) return router.refresh();
      if (tries >= TRIES) return setSlow(true);
      timer = setTimeout(tick, EVERY_MS);
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [check, router]);

  return (
    <div role="status" className="space-y-2">
      <p className="font-medium">Confirming your payment…</p>
      <p className="text-sm text-ink-2">
        {slow
          ? "This is taking longer than usual. If you paid, your booking will confirm as soon as Paystack tells us. Reload this page in a minute."
          : "This usually takes a few seconds. You can keep this page open."}
      </p>
    </div>
  );
}
