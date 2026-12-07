// What can happen to a booking (docs/plan.md §7.2). Anything not listed here
// is refused, so a stray click or a late webhook can't put a booking in an
// impossible state.
//
//   held ──(paid / no deposit)──► confirmed ──► completed
//     │                               ├───────► no_show
//     └──(timer fires)──► expired     └───────► cancelled
//                           │
//                           └──(paid late, time still free)──► confirmed
//
// A held booking can also be cancelled (the customer gives up while paying),
// and a reschedule keeps a booking confirmed while moving its time. A payment
// that lands after the hold ran out confirms the booking only if nobody else
// has taken the time since; otherwise the deposit is refunded (plan §7.4).

export const BOOKING_STATUSES = [
  "held",
  "confirmed",
  "completed",
  "no_show",
  "cancelled",
  "expired",
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Why a booking changes status, recorded in its history. */
export type BookingAction =
  | "confirm" // deposit paid, or none needed
  | "expire" // the hold ran out before payment
  | "confirm_late" // paid after the hold ran out, and the time was still free
  | "complete" // the appointment happened
  | "mark_no_show"
  | "cancel";

const TRANSITIONS: Record<
  BookingStatus,
  Partial<Record<BookingAction, BookingStatus>>
> = {
  held: { confirm: "confirmed", expire: "expired", cancel: "cancelled" },
  confirmed: {
    complete: "completed",
    mark_no_show: "no_show",
    cancel: "cancelled",
  },
  completed: {},
  no_show: {},
  cancelled: {},
  expired: { confirm_late: "confirmed" },
};

export type Transition =
  | { ok: true; from: BookingStatus; to: BookingStatus }
  | { ok: false; from: BookingStatus; reason: string };

const REFUSALS: Record<BookingStatus, string> = {
  held: "This booking is still waiting for payment.",
  confirmed: "This booking is already confirmed.",
  completed: "This booking has already happened.",
  no_show: "This booking was marked as a no-show.",
  cancelled: "This booking was cancelled.",
  expired: "This booking's hold ran out before it was paid.",
};

/** The status after `action`, or why it isn't allowed. */
export function transition(
  from: BookingStatus,
  action: BookingAction,
): Transition {
  const to = TRANSITIONS[from][action];
  return to
    ? { ok: true, from, to }
    : { ok: false, from, reason: REFUSALS[from] };
}

/** Statuses that keep the time taken (the exclusion constraint covers these). */
export const BLOCKING_STATUSES: readonly BookingStatus[] = [
  "held",
  "confirmed",
];

/**
 * The booking is over, one way or another; nothing more can happen to it.
 * An expired hold isn't final: a late payment can still bring it back.
 */
export const isFinal = (status: BookingStatus) =>
  Object.keys(TRANSITIONS[status]).length === 0;
