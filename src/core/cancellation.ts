// What a customer can do with their own booking, and what it costs them
// (docs/plan.md M6). Before the business's free-cancellation window they can
// cancel with a full refund, or move the booking; inside it they can still
// cancel, but a paid deposit is kept. Owners cancelling always refund.
import type { Kobo } from "./money";

const HOUR = 60 * 60 * 1000;

export type ChangeTerms = {
  /** Until when cancelling is free and moving is allowed. */
  freeUntil: Date;
  /** The appointment has started; nothing can change online. */
  started: boolean;
  free: boolean;
  canCancel: boolean;
  canReschedule: boolean;
  /** Paid deposit that goes back if they cancel now. */
  refundKobo: Kobo;
  /** Paid deposit the business keeps if they cancel now. */
  keptKobo: Kobo;
};

export function changeTerms({
  startsAt,
  now,
  windowHours,
  paidKobo,
}: {
  startsAt: Date;
  now: Date;
  /** The business's free-cancellation window. */
  windowHours: number;
  /** Deposit actually paid (0 if none, or not paid). */
  paidKobo: Kobo;
}): ChangeTerms {
  const freeUntil = new Date(startsAt.getTime() - windowHours * HOUR);
  const started = now.getTime() >= startsAt.getTime();
  const free = !started && now.getTime() < freeUntil.getTime();
  return {
    freeUntil,
    started,
    free,
    canCancel: !started,
    canReschedule: free,
    refundKobo: free ? paidKobo : 0,
    keptKobo: free || started ? 0 : paidKobo,
  };
}
