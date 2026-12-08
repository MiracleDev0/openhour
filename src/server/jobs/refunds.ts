import "server-only";
import { db } from "../db";
import { paystack } from "../paystack";
import { sendDueRefunds } from "../payments";
import { inngest, type BookingCancelled } from "./client";

/**
 * Makes sure a cancelled booking's deposit goes back. The cancel button tries
 * straight away; this retries with backoff if Paystack was down then.
 */
export const refundDeposit = inngest.createFunction(
  {
    id: "refund-deposit",
    triggers: [{ event: "booking/cancelled", if: "event.data.refundKobo > 0" }],
  },
  async ({ event, step }) => {
    const { bookingId } = event.data as BookingCancelled["data"];
    return step.run("send-refunds", () =>
      sendDueRefunds(db, paystack, bookingId),
    );
  },
);
