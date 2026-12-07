"use server";

// Customers book without an account. The database has the final say on
// clashes: the booking_no_overlap constraint rejects a second booking for the
// same person and time even if two requests pass the availability check at once.
import { createHmac } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { nearestSlots } from "@/core/availability";
import { formatInstant, instantToWallClock } from "@/core/time";
import { fieldErrors, formText, type FormState } from "@/lib/form";
import { bookSlot } from "@/server/booking";
import { db } from "@/server/db";
import { booking, payment } from "@/server/db/schema";
import { emit } from "@/server/jobs/client";
import { paystack } from "@/server/paystack";
import { settlePayment, startCheckout } from "@/server/payments";
import {
  getAvailability,
  getBookableService,
  getBookingBusiness,
  getBookingByToken,
  hashToken,
} from "./queries";
import { customerDetailsSchema, slotChoiceSchema } from "./schema";

type Details = { name: string; email: string; phone: string };

export type BookingFormState = FormState<Details> & {
  /** Set when the time went while they were typing; offers nearby times instead. */
  taken?: {
    message: string;
    alternatives: { start: string; label: string }[];
  };
};

/**
 * The private link token for a booking attempt. Derived from the attempt's
 * idempotency key, so a retried submit lands on the same confirmation page,
 * and only the hash is stored.
 */
function linkToken(businessId: string, key: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  return createHmac("sha256", secret)
    .update(`booking-link:${businessId}:${key}`)
    .digest("base64url");
}

/** How long a time is kept for someone paying a deposit (plan §7.2). */
const HOLD_MINUTES = 10;

const UNAVAILABLE =
  "We couldn't book that just now. Go back and choose your time again.";

export async function createBooking(
  slug: string,
  _: BookingFormState,
  form: FormData,
): Promise<BookingFormState> {
  const values = {
    name: formText(form, "name"),
    email: formText(form, "email"),
    phone: formText(form, "phone"),
  };
  const details = customerDetailsSchema.safeParse(values);
  if (!details.success)
    return { values, fieldErrors: fieldErrors(details.error) };

  const choice = slotChoiceSchema.safeParse({
    serviceId: formText(form, "serviceId"),
    staff: formText(form, "staff"),
    start: formText(form, "start"),
    key: formText(form, "key"),
  });
  if (!choice.success) return { values, formError: UNAVAILABLE };
  const { serviceId, staff: staffChoice, start, key } = choice.data;

  const biz = await getBookingBusiness(slug);
  const svc = biz ? await getBookableService(biz.id, serviceId) : null;
  if (!biz || !svc) return { values, formError: UNAVAILABLE };
  // A deposit is paid on the next page, while the time is held for them.
  const needsDeposit = svc.depositKobo > 0;

  const token = linkToken(biz.id, key);
  const done = `/${slug}/booked/${token}`;
  const staffId = staffChoice === "any" ? null : staffChoice;
  const { date } = instantToWallClock(start, biz.timezone);

  const takenResult = async (): Promise<BookingFormState> => {
    const around = await getAvailability({
      biz,
      svc,
      staffId,
      from: date,
      days: 7,
    });
    const label = formatInstant(start, biz.timezone);
    const alternatives = nearestSlots(around, start, 3).map((s) => ({
      start: s.start.toISOString(),
      label: formatInstant(s.start, biz.timezone, "day-time"),
    }));
    return {
      values,
      taken: {
        message: alternatives.length
          ? `Someone just booked ${label}. Tap a nearby time to book it instead.`
          : `Someone just booked ${label}, and there are no other times this week.`,
        alternatives,
      },
    };
  };

  // Is the time still offered, and who takes it?
  const [day] = await getAvailability({
    biz,
    svc,
    staffId,
    from: date,
    days: 1,
  });
  const slot = day?.slots.find((s) => s.start.getTime() === start.getTime());
  if (!slot) {
    // A retried submit for a booking that already went through.
    const [existing] = await db
      .select({ id: booking.id })
      .from(booking)
      .where(
        and(eq(booking.businessId, biz.id), eq(booking.idempotencyKey, key)),
      );
    if (existing) redirect(done);
    return takenResult();
  }

  const holdExpiresAt = new Date(Date.now() + HOLD_MINUTES * 60_000);
  let result;
  try {
    result = await bookSlot(db, {
      businessId: biz.id,
      staffId: slot.staffIds[0],
      service: svc,
      start,
      customer: details.data,
      ...(needsDeposit
        ? {
            status: "held" as const,
            holdExpiresAt,
          }
        : { status: "confirmed" as const }),
      manageTokenHash: hashToken(token),
      idempotencyKey: key,
      source: { via: "booking-page", staffChoice },
    });
  } catch (error) {
    console.error("create booking failed", error);
    return { values, formError: UNAVAILABLE };
  }
  if (!result.ok) return takenResult();
  if (needsDeposit && !result.duplicate) {
    // Starts the timer that frees the time if the deposit isn't paid.
    await emit({
      name: "booking/held",
      data: {
        bookingId: result.bookingId,
        holdExpiresAt: holdExpiresAt.toISOString(),
      },
    });
  }

  redirect(done);
}

export type PayState = { error?: string };

/** The link back from Paystack's checkout to this booking's page. */
async function bookingUrl(path: string) {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto =
    h.get("x-forwarded-proto") ??
    (host?.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}${path}`;
}

/** Sends the customer to Paystack to pay the deposit on a held booking. */
export async function payDeposit(
  slug: string,
  token: string,
): Promise<PayState> {
  const b = await getBookingByToken(slug, token);
  if (!b) return { error: UNAVAILABLE };
  if (!b.holdRunning) {
    refresh();
    return { error: "This time isn't being held any more." };
  }

  let checkout: string;
  try {
    checkout = await startCheckout(db, paystack, {
      bookingId: b.id,
      amountKobo: b.depositKobo,
      email: b.customerEmail,
      callbackUrl: await bookingUrl(`/${slug}/booked/${token}`),
      metadata: { business: b.businessName, service: b.serviceName },
    });
  } catch (error) {
    console.error("start checkout failed", error);
    return {
      error:
        "We couldn't open the payment page. Nothing was charged. Try again in a minute.",
    };
  }
  redirect(checkout);
}

/**
 * Called by the page the customer lands on after paying. Asks Paystack
 * directly, so it confirms the booking even if the webhook is slow, and
 * shows the new state.
 */
export async function checkPayment(
  slug: string,
  token: string,
  reference: string,
): Promise<{ settled: boolean }> {
  const b = await getBookingByToken(slug, token);
  if (!b || b.status !== "held") {
    refresh();
    return { settled: true };
  }
  // Only this booking's own payments, whatever the link says.
  const [mine] = await db
    .select({ reference: payment.reference })
    .from(payment)
    .where(and(eq(payment.bookingId, b.id), eq(payment.reference, reference)));
  if (!mine) return { settled: false };
  try {
    const outcome = await settlePayment(db, paystack, reference, "return");
    const settled = outcome !== "not_paid" && outcome !== "unknown";
    if (settled) refresh();
    return { settled };
  } catch (error) {
    console.error("check payment failed", error);
    return { settled: false };
  }
}
