"use server";

import { refresh } from "next/cache";
import { formText, type FormState } from "@/lib/form";
import { getStaffForUser } from "@/features/business/queries";
import { can } from "@/core/permissions";
import { requireBusiness } from "@/server/authz";
import { cancelBooking, markBooking, type Outcome } from "@/server/booking";
import { db } from "@/server/db";
import { paystack } from "@/server/paystack";
import { sendDueRefunds } from "@/server/payments";

export type OutcomeResult = { ok: true } | { ok: false; reason: string };

/** Completed or no-show. Staff can mark their own bookings; owners and managers, anyone's. */
export async function setOutcome(
  bookingId: string,
  outcome: Outcome,
): Promise<OutcomeResult> {
  const ctx = await requireBusiness();
  let staffId: string | undefined;
  if (!can(ctx.role, "bookings.all")) {
    const me = await getStaffForUser(ctx.businessId, ctx.user.id);
    if (!me) return { ok: false, reason: "That booking doesn't exist." };
    staffId = me.id;
  }
  const result = await markBooking(db, {
    bookingId,
    businessId: ctx.businessId,
    outcome,
    actor: { type: ctx.role, id: ctx.user.id },
    staffId,
  });
  if (result.ok) refresh();
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

type CancelFields = { reason: string };

/**
 * The owner or a manager cancels a booking. It's the business calling it off, so a paid
 * deposit goes back in full. The refund is tried straight away; if Paystack
 * is down, an Inngest job keeps trying.
 */
export async function cancelForBusiness(
  _: FormState<CancelFields>,
  form: FormData,
): Promise<FormState<CancelFields>> {
  const ctx = await requireBusiness();
  const reason = formText(form, "reason").trim();
  const values = { reason };
  if (!can(ctx.role, "bookings.all"))
    return {
      values,
      formError: "Only the owner or a manager can cancel bookings.",
    };
  if (!reason)
    return {
      values,
      fieldErrors: { reason: "Say why, so the customer knows" },
    };
  if (reason.length > 300)
    return { values, fieldErrors: { reason: "Keep it under 300 characters" } };

  const bookingId = formText(form, "bookingId");
  const result = await cancelBooking(db, {
    bookingId,
    businessId: ctx.businessId,
    actor: { type: ctx.role, id: ctx.user.id },
    reason,
    refundDeposit: true,
  });
  if (!result.ok) return { values, formError: result.reason };
  if (result.refundKobo) {
    try {
      await sendDueRefunds(db, paystack, bookingId);
    } catch (error) {
      // Still refund_due: the refund-deposit job tries again.
      console.error("refund failed; will retry", { bookingId, error });
    }
  }
  refresh();
  return { saved: true };
}
