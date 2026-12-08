import "server-only";
import { and, asc, desc, eq, gt, inArray, lt, or, sql } from "drizzle-orm";
import { db } from "@/server/db";
import {
  booking,
  bookingEvent,
  customer,
  payment,
  service,
  staff,
  user,
} from "@/server/db/schema";
import { isUuid } from "@/features/business/queries";

/**
 * Bookings that overlap a day, for the diary: running holds, confirmed, and
 * ones already marked completed or no-show. Cancelled and expired ones are
 * left off; they don't take up time.
 */
export async function getDayBookings({
  businessId,
  from,
  until,
  staffId,
}: {
  businessId: string;
  from: Date;
  until: Date;
  staffId?: string;
}) {
  return db
    .select({
      id: booking.id,
      status: booking.status,
      staffId: booking.staffId,
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      holdExpiresAt: booking.holdExpiresAt,
      priceKobo: booking.priceKobo,
      serviceName: service.name,
      staffName: staff.displayName,
      customerName: customer.name,
    })
    .from(booking)
    .innerJoin(service, eq(service.id, booking.serviceId))
    .innerJoin(staff, eq(staff.id, booking.staffId))
    .innerJoin(customer, eq(customer.id, booking.customerId))
    .where(
      and(
        eq(booking.businessId, businessId),
        or(
          inArray(booking.status, ["confirmed", "completed", "no_show"]),
          and(
            eq(booking.status, "held"),
            gt(booking.holdExpiresAt, sql`now()`),
          ),
        ),
        gt(booking.endsAt, from),
        lt(booking.startsAt, until),
        staffId ? eq(booking.staffId, staffId) : undefined,
      ),
    )
    .orderBy(asc(booking.startsAt));
}

export type DayBooking = Awaited<ReturnType<typeof getDayBookings>>[number];

/**
 * One booking with its customer, payments and history, for the side panel.
 * Null if it isn't this business's (or, for staff, isn't theirs).
 */
export async function getBookingDetail({
  businessId,
  bookingId,
  staffId,
}: {
  businessId: string;
  bookingId: string;
  staffId?: string;
}) {
  if (!isUuid(bookingId)) return null;
  const [row] = await db
    .select({
      id: booking.id,
      status: booking.status,
      staffId: booking.staffId,
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      holdExpiresAt: booking.holdExpiresAt,
      priceKobo: booking.priceKobo,
      depositKobo: booking.depositKobo,
      notes: booking.notes,
      started: sql<boolean>`${booking.startsAt} <= now()`,
      serviceName: service.name,
      staffName: staff.displayName,
      customerName: customer.name,
      customerEmail: customer.email,
      customerPhone: customer.phone,
    })
    .from(booking)
    .innerJoin(service, eq(service.id, booking.serviceId))
    .innerJoin(staff, eq(staff.id, booking.staffId))
    .innerJoin(customer, eq(customer.id, booking.customerId))
    .where(
      and(
        eq(booking.id, bookingId),
        eq(booking.businessId, businessId),
        staffId ? eq(booking.staffId, staffId) : undefined,
      ),
    );
  if (!row) return null;
  const [payments, history] = await Promise.all([
    db
      .select({
        status: payment.status,
        amountKobo: payment.amountKobo,
        paidAt: payment.paidAt,
      })
      .from(payment)
      .where(eq(payment.bookingId, bookingId))
      .orderBy(desc(payment.createdAt)),
    db
      .select({
        id: bookingEvent.id,
        type: bookingEvent.type,
        toStatus: bookingEvent.toStatus,
        actorType: bookingEvent.actorType,
        actorName: user.name,
        data: bookingEvent.data,
        at: bookingEvent.at,
      })
      .from(bookingEvent)
      .leftJoin(user, eq(user.id, bookingEvent.actorId))
      .where(eq(bookingEvent.bookingId, bookingId))
      .orderBy(asc(bookingEvent.at)),
  ]);
  // What the customer has actually paid, and whether it's on its way back.
  const deposit =
    payments.find((p) => p.status === "success") ??
    payments.find((p) => p.status === "refund_due" || p.status === "refunded");
  return { ...row, deposit: deposit ?? null, history };
}

export type BookingDetail = NonNullable<
  Awaited<ReturnType<typeof getBookingDetail>>
>;
