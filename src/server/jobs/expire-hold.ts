import "server-only";
import { expireHoldIfStillHeld } from "../booking";
import { db } from "../db";
import { inngest, type BookingHeld } from "./client";

/**
 * Wakes when a hold runs out and expires the booking if it wasn't paid
 * (plan §7.2). Paying cancels the wait. If this runs late, nothing is
 * blocked meanwhile: availability ignores lapsed holds, and the next
 * booking for that person clears them in its own transaction.
 */
export const expireHold = inngest.createFunction(
  {
    id: "expire-hold",
    triggers: [{ event: "booking/held" }],
    cancelOn: [{ event: "booking/confirmed", match: "data.bookingId" }],
  },
  async ({ event, step }) => {
    const { bookingId, holdExpiresAt } = event.data as BookingHeld["data"];
    await step.sleepUntil("wait-for-hold", new Date(holdExpiresAt));
    return step.run("expire", () => expireHoldIfStillHeld(db, bookingId));
  },
);

export const functions = [expireHold];
