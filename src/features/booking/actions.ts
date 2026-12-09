"use server";

// Customers book without an account. The database has the final say on
// clashes: the booking_no_overlap constraint rejects a second booking for the
// same person and time even if two requests pass the availability check at once.
import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { nearestSlots } from "@/core/availability";
import { changeTerms } from "@/core/cancellation";
import { formatInstant, instantToWallClock } from "@/core/time";
import { fieldErrors, formText, type FormState } from "@/lib/form";
import { bookSlot, cancelBooking, rescheduleBooking } from "@/server/booking";
import { bookingLinkToken } from "@/server/booking-links";
import { db } from "@/server/db";
import { booking, payment } from "@/server/db/schema";
import { emit } from "@/server/jobs/client";
import { paystack } from "@/server/paystack";
import {
  sendDueRefunds,
  settlePayment,
  startCheckout,
} from "@/server/payments";
import {
  getAvailability,
  getBookableService,
  getBookingBusiness,
  getBookingByToken,
  hashToken,
} from "./queries";
import { demoEmailCheck, visitorIpHash } from "@/features/demo/email-caps";
import { customerDetailsSchema, slotChoiceSchema } from "./schema";

type Details = { name: string; email: string; phone: string };

export type BookingFormState = FormState<Details> & {
  /** Set when the time went while they were typing; offers nearby times instead. */
  taken?: {
    message: string;
    alternatives: { start: string; label: string }[];
  };
};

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

  // Derived from the key, so a retried submit lands on the same page.
  const token = bookingLinkToken(biz.id, key);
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
  // Demo bookings email real people, within a few a day each.
  const ipHash = biz.isDemo ? await visitorIpHash() : null;
  const emailCustomer = biz.isDemo
    ? (await demoEmailCheck(db, { email: details.data.email, ipHash })).send
    : true;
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
      source: { via: "booking-page", staffChoice, ...(ipHash && { ipHash }) },
      emailCustomer,
    });
  } catch (error) {
    console.error("create booking failed", error);
    return { values, formError: UNAVAILABLE };
  }
  if (!result.ok) return takenResult();
  if (!needsDeposit && !result.duplicate) {
    // Confirmation email now, reminder the day before.
    await emit({
      name: "booking/confirmed",
      data: { bookingId: result.bookingId },
    });
    await emit({ name: "booking/team", data: { bookingId: result.bookingId } });
  }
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
  // Held bookings come from the booking page, which always asks for an email.
  if (!b || !b.customerEmail) return { error: UNAVAILABLE };
  if (!b.holdRunning) {
    refresh();
    return { error: "This time isn't being held any more." };
  }
  // Demo businesses take test payments only, never a real card.
  if (b.isDemo && !process.env.PAYSTACK_SECRET_KEY?.startsWith("sk_test_")) {
    return { error: "Payments are switched off in the demo right now." };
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

export type ManageState = { error?: string };

/** What the customer has actually paid, for the cancellation rules. */
const paidKobo = (
  b: NonNullable<Awaited<ReturnType<typeof getBookingByToken>>>,
) => (b.payment?.status === "success" ? b.payment.amountKobo : 0);

/**
 * The customer cancels from their private link. Before the business's
 * window it's free and a paid deposit is refunded; inside it, the deposit is
 * kept. The rules are checked here, on the server, with the server's clock.
 */
export async function cancelMyBooking(
  slug: string,
  token: string,
  _: ManageState,
  form: FormData,
): Promise<ManageState> {
  const b = await getBookingByToken(slug, token);
  if (!b || b.status !== "confirmed")
    return { error: "This booking can't be cancelled online any more." };
  const terms = changeTerms({
    startsAt: b.startsAt,
    now: new Date(),
    windowHours: b.cancelWindowHours,
    paidKobo: paidKobo(b),
  });
  if (!terms.canCancel)
    return {
      error: `Your appointment has started. Contact ${b.businessName} instead.`,
    };
  const reason = formText(form, "reason").trim().slice(0, 300);
  const result = await cancelBooking(db, {
    bookingId: b.id,
    businessId: b.businessId,
    actor: { type: "customer" },
    reason: reason || undefined,
    refundDeposit: terms.free,
    keepDeposit: !terms.free,
  });
  if (!result.ok) return { error: result.reason };
  if (result.refundKobo) {
    try {
      await sendDueRefunds(db, paystack, b.id);
    } catch (error) {
      // Still refund_due: the refund-deposit job tries again.
      console.error("refund failed; will retry", { bookingId: b.id, error });
    }
  }
  refresh();
  return {};
}

/**
 * The customer moves their booking to another free time with the same
 * person. Only before the window; the time must be one the page offered.
 */
export async function moveMyBooking(
  slug: string,
  token: string,
  _: ManageState,
  form: FormData,
): Promise<ManageState> {
  const b = await getBookingByToken(slug, token);
  if (!b || b.status !== "confirmed")
    return { error: "This booking can't be moved online any more." };
  const now = new Date();
  const terms = changeTerms({
    startsAt: b.startsAt,
    now,
    windowHours: b.cancelWindowHours,
    paidKobo: paidKobo(b),
  });
  if (!terms.canReschedule)
    return {
      error: `It's too close to your appointment to move it online. Call ${b.businessName} instead.`,
    };

  const start = new Date(formText(form, "start"));
  if (Number.isNaN(start.getTime())) return { error: "Pick a time first." };
  const [biz, svc] = await Promise.all([
    getBookingBusiness(slug),
    getBookableService(b.businessId, b.serviceId),
  ]);
  if (!biz || !svc || !svc.team.some((s) => s.id === b.staffId))
    return {
      error: `This service can't be moved online. Call ${b.businessName} instead.`,
    };
  // Only a time that's really free: hours, notice, time off and other bookings.
  const day = instantToWallClock(start, biz.timezone).date;
  const [free] = await getAvailability({
    biz,
    svc,
    staffId: b.staffId,
    from: day,
    days: 1,
    now,
    ignoreBookingId: b.id,
  });
  if (!free?.slots.some((s) => s.start.getTime() === start.getTime()))
    return { error: "That time isn't free any more. Pick another." };

  const moved = await rescheduleBooking(db, {
    bookingId: b.id,
    businessId: b.businessId,
    start,
    actor: { type: "customer" },
  });
  if (!moved.ok)
    return {
      error:
        moved.reason === "taken"
          ? "Someone just booked that time. Pick another."
          : (moved.message ?? "This booking can't be moved."),
    };
  redirect(`/${slug}/booked/${token}?moved=1`);
}
