"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { can } from "@/core/permissions";
import { formatInstant, instantToWallClock } from "@/core/time";
import { getStaffForUser } from "@/features/business/queries";
import {
  getBookableService,
  getBookingBusiness,
  hashToken,
} from "@/features/booking/queries";
import { slotChoiceSchema } from "@/features/booking/schema";
import { demoEmailCheck, visitorIpHash } from "@/features/demo/email-caps";
import { fieldErrors, formText, type FormState } from "@/lib/form";
import { requireBusiness } from "@/server/authz";
import { bookSlot } from "@/server/booking";
import { bookingLinkToken } from "@/server/booking-links";
import { db } from "@/server/db";
import { booking } from "@/server/db/schema";
import { emit } from "@/server/jobs/client";
import { deskAvailability } from "./desk";

type DeskFields = {
  start: string;
  name: string;
  phone: string;
  email: string;
  channel: string;
};

export type DeskBookingState = FormState<DeskFields>;

const detailsSchema = z.object({
  start: z.iso
    .datetime({ offset: true, error: "Choose a time" })
    .transform((v) => new Date(v)),
  name: z
    .string()
    .trim()
    .min(2, "Enter their name")
    .max(80, "Keep the name under 80 characters"),
  phone: z
    .string()
    .trim()
    .refine(
      (v) => /^\+?[0-9 ()-]{7,20}$/.test(v),
      "Enter a phone number like 0803 123 4567",
    ),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(
      z.union([
        z.literal(""),
        z.email("Enter an email address like name@example.com, or leave it"),
      ]),
    )
    .transform((v) => v || null),
  channel: z.enum(["walk-in", "phone"]),
});

const GONE =
  "That service or person isn't available for booking any more. Start again.";

/**
 * Adds a walk-in or phone booking. Confirmed straight away with no deposit
 * (they pay at the counter); a confirmation email goes only if they gave an
 * address. Staff can add bookings for themselves; the owner and managers,
 * for anyone.
 */
export async function createDeskBooking(
  _: DeskBookingState,
  form: FormData,
): Promise<DeskBookingState> {
  const ctx = await requireBusiness();
  const values = {
    start: formText(form, "start"),
    name: formText(form, "name"),
    phone: formText(form, "phone"),
    email: formText(form, "email"),
    channel: formText(form, "channel"),
  };
  const details = detailsSchema.safeParse(values);
  if (!details.success)
    return { values, fieldErrors: fieldErrors(details.error) };
  const { start, name, phone, email, channel } = details.data;

  const choice = slotChoiceSchema.safeParse({
    serviceId: formText(form, "serviceId"),
    staff: formText(form, "staffId"),
    start: values.start,
    key: formText(form, "key"),
  });
  if (!choice.success || choice.data.staff === "any")
    return { values, formError: GONE };
  const { serviceId, staff: staffId, key } = choice.data;

  if (!can(ctx.role, "bookings.all")) {
    const me = await getStaffForUser(ctx.businessId, ctx.user.id);
    if (me?.id !== staffId)
      return { values, formError: "You can add bookings for yourself only." };
  }
  const biz = await getBookingBusiness(ctx.slug);
  const svc = biz ? await getBookableService(biz.id, serviceId) : null;
  if (!biz || !svc || !svc.team.some((s) => s.id === staffId))
    return { values, formError: GONE };

  const { date } = instantToWallClock(start, biz.timezone);
  const done = (bookingId: string) =>
    `/dashboard?day=${date}&booking=${bookingId}`;
  const taken: DeskBookingState = {
    values: { ...values, start: "" },
    fieldErrors: {
      start: `${formatInstant(start, biz.timezone)} has just been taken. Choose another time.`,
    },
  };

  const [day] = await deskAvailability({
    biz,
    svc,
    staffId,
    from: date,
    days: 1,
  });
  if (!day?.slots.some((s) => s.start.getTime() === start.getTime())) {
    // A retried submit for a booking that already went through.
    const [existing] = await db
      .select({ id: booking.id })
      .from(booking)
      .where(
        and(eq(booking.businessId, biz.id), eq(booking.idempotencyKey, key)),
      );
    if (existing) redirect(done(existing.id));
    return taken;
  }

  // Demo bookings email real people, within a few a day each.
  const ipHash = biz.isDemo ? await visitorIpHash() : null;
  const emailCustomer =
    !biz.isDemo || (await demoEmailCheck(db, { email, ipHash })).send;
  let result;
  try {
    result = await bookSlot(db, {
      businessId: biz.id,
      staffId,
      // Paid at the counter: no deposit to collect.
      service: { ...svc, depositKobo: 0 },
      start,
      customer: { name, phone, email },
      actor: { type: ctx.role, id: ctx.user.id },
      status: "confirmed",
      manageTokenHash: hashToken(bookingLinkToken(biz.id, key)),
      idempotencyKey: key,
      source: { via: "dashboard", channel, ...(ipHash && { ipHash }) },
      emailCustomer,
    });
  } catch (error) {
    console.error("desk booking failed", error);
    return {
      values,
      formError: "We couldn't add that booking. Try again in a moment.",
    };
  }
  if (!result.ok) return taken;
  if (email && !result.duplicate)
    await emit({
      name: "booking/confirmed",
      data: { bookingId: result.bookingId },
    });
  if (!result.duplicate)
    await emit({
      name: "booking/team",
      data: { bookingId: result.bookingId, byUserId: ctx.user.id },
    });
  redirect(done(result.bookingId));
}
