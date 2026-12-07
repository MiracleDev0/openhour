"use server";

// Customers book without an account. The database has the final say on
// clashes: the booking_no_overlap constraint rejects a second booking for the
// same person and time even if two requests pass the availability check at once.
import { createHmac } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { nearestSlots } from "@/core/availability";
import { formatInstant, instantToWallClock } from "@/core/time";
import { fieldErrors, formText, type FormState } from "@/lib/form";
import { bookSlot } from "@/server/booking";
import { db } from "@/server/db";
import { booking } from "@/server/db/schema";
import {
  getAvailability,
  getBookableService,
  getBookingBusiness,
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
  if (svc.depositKobo > 0) {
    return {
      values,
      formError: `${svc.name} needs a deposit, and paying online opens soon. Contact ${biz.name} to book it.`,
    };
  }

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
          ? `Someone just booked ${label}. The nearest free times are below.`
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

  let result;
  try {
    result = await bookSlot(db, {
      businessId: biz.id,
      staffId: slot.staffIds[0],
      service: svc,
      start,
      customer: details.data,
      status: "confirmed",
      manageTokenHash: hashToken(token),
      idempotencyKey: key,
      source: { via: "booking-page", staffChoice },
    });
  } catch (error) {
    console.error("create booking failed", error);
    return { values, formError: UNAVAILABLE };
  }
  if (!result.ok) return takenResult();

  redirect(done);
}
