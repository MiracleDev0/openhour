import "server-only";
// Background work runs on Inngest: durable timers and retries with no worker
// to host (docs/plan.md §5). Locally, run `pnpm jobs:dev` for the dev server.
import { Inngest } from "inngest";

export const inngest = new Inngest({ id: "openhour" });

export type BookingHeld = {
  name: "booking/held";
  data: { bookingId: string; holdExpiresAt: string };
};
export type BookingConfirmed = {
  name: "booking/confirmed";
  data: { bookingId: string };
};
export type BookingCancelled = {
  name: "booking/cancelled";
  /**
   * refundKobo: the deposit is going back. keptKobo: the customer cancelled
   * inside the window, so the business keeps it.
   */
  data: { bookingId: string; refundKobo?: number; keptKobo?: number };
};
export type BookingRescheduled = {
  name: "booking/rescheduled";
  /** startsAt: the new time, so a later move can call this run off. */
  data: { bookingId: string; startsAt: string };
};
export type BookingReassigned = {
  name: "booking/reassigned";
  /** fromStaffName: who the booking was with, for the email. */
  data: { bookingId: string; fromStaffName: string };
};
export type BookingForTeam = {
  name: "booking/team";
  /**
   * Tell the staff member it's with, and the owner, about a booking.
   * byUserId: whoever made it, who doesn't need telling. reassignedFrom: it
   * was handed over from this person.
   */
  data: {
    bookingId: string;
    byUserId?: string;
    reassignedFrom?: string;
    /** New (the default), moved or cancelled. */
    kind?: "new" | "moved" | "cancelled";
    /** A move: the old start and the new one. */
    movedFrom?: string;
    startsAt?: string;
  };
};
export type StaffInvited = {
  name: "team/invited";
  /** The invite link itself never leaves our database. */
  data: { staffId: string };
};
export type DemoResetRequested = {
  name: "demo/reset";
  data: Record<string, never>;
};
export type AppEvent =
  | BookingHeld
  | BookingConfirmed
  | BookingCancelled
  | BookingRescheduled
  | BookingReassigned
  | BookingForTeam
  | DemoResetRequested
  | StaffInvited;

/**
 * Sends an event after the database work has committed. Never throws: the
 * events tidy up and notify, but nothing's correctness depends on them (a
 * lapsed hold stops blocking its time even if the timer never fires).
 * Without Inngest set up, as in CI's end-to-end tests, it does nothing. Local
 * test runs set NO_BACKGROUND_JOBS, so they never reach the real Inngest with
 * bookings it can't find.
 */
export async function emit(event: AppEvent) {
  if (process.env.NO_BACKGROUND_JOBS) return;
  if (!process.env.INNGEST_EVENT_KEY && !process.env.INNGEST_DEV) return;
  try {
    await inngest.send(event);
  } catch (error) {
    console.error("couldn't send event", event.name, error);
  }
}

/** Whether emails actually go out: Gmail and Inngest are both set up. */
export const emailsEnabled = () =>
  !!(
    process.env.GMAIL_USER &&
    process.env.GMAIL_APP_PASSWORD &&
    (process.env.INNGEST_EVENT_KEY || process.env.INNGEST_DEV)
  );
