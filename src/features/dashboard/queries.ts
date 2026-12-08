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
      customerId: customer.id,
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

export const BOOKING_VIEWS = ["upcoming", "past", "cancelled", "all"] as const;
export type BookingView = (typeof BOOKING_VIEWS)[number];

/** For ILIKE: the search text matched literally. */
const likeText = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/**
 * The Bookings table: one page of a view, newest first except upcoming,
 * which is soonest first. Cancelled ones carry the reason and who cancelled.
 */
export async function listBookings({
  businessId,
  view,
  staffId,
  customerId,
  q,
  limit = 50,
  offset = 0,
}: {
  businessId: string;
  view: BookingView;
  staffId?: string;
  customerId?: string;
  q?: string;
  limit?: number;
  offset?: number;
}) {
  const now = sql`now()`;
  const inView = {
    upcoming: and(
      gt(booking.endsAt, now),
      or(
        eq(booking.status, "confirmed"),
        and(eq(booking.status, "held"), gt(booking.holdExpiresAt, now)),
      ),
    ),
    past: and(
      sql`${booking.endsAt} <= now()`,
      inArray(booking.status, ["confirmed", "completed", "no_show"]),
    ),
    cancelled: eq(booking.status, "cancelled"),
    // Lapsed holds never became bookings; they'd only be noise here.
    all: sql`${booking.status} <> 'expired'`,
  }[view];
  const cancelled = sql<{ reason: string | null; by: string | null } | null>`(
    select json_build_object(
      'reason', e.data->>'reason',
      'by', coalesce(u.name, e.actor_type)
    )
    from ${bookingEvent} e
    left join ${user} u on u.id = e.actor_id
    where e.booking_id = ${booking.id} and e.type = 'cancelled'
    order by e.at desc
    limit 1
  )`;
  const rows = await db
    .select({
      id: booking.id,
      status: booking.status,
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      priceKobo: booking.priceKobo,
      serviceName: service.name,
      staffName: staff.displayName,
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone,
      cancelled,
    })
    .from(booking)
    .innerJoin(service, eq(service.id, booking.serviceId))
    .innerJoin(staff, eq(staff.id, booking.staffId))
    .innerJoin(customer, eq(customer.id, booking.customerId))
    .where(
      and(
        eq(booking.businessId, businessId),
        inView,
        staffId ? eq(booking.staffId, staffId) : undefined,
        customerId ? eq(booking.customerId, customerId) : undefined,
        q
          ? or(
              sql`${customer.name} ilike ${likeText(q)}`,
              sql`${customer.email} ilike ${likeText(q)}`,
              sql`${customer.phone} ilike ${likeText(q)}`,
            )
          : undefined,
      ),
    )
    .orderBy(
      view === "upcoming" ? asc(booking.startsAt) : desc(booking.startsAt),
    )
    // One extra, to know whether there's another page.
    .limit(limit + 1)
    .offset(offset);
  return { rows: rows.slice(0, limit), more: rows.length > limit };
}

export type BookingRow = Awaited<
  ReturnType<typeof listBookings>
>["rows"][number];

/** Everyone who has booked, with how it's gone, most recent first. */
export async function listCustomers({
  businessId,
  q,
  limit = 50,
  offset = 0,
}: {
  businessId: string;
  q?: string;
  limit?: number;
  offset?: number;
}) {
  const counted = (status: string) =>
    sql<number>`count(*) filter (where ${booking.status} = ${status})::int`;
  const rows = await db
    .select({
      id: customer.id,
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      completed: counted("completed"),
      noShows: counted("no_show"),
      cancelled: counted("cancelled"),
      upcoming: sql<number>`count(*) filter (where ${booking.status} in ('confirmed', 'held') and ${booking.endsAt} > now())::int`,
      lastBooked: sql<Date | null>`max(${booking.startsAt}) filter (where ${booking.status} <> 'expired')`,
    })
    .from(customer)
    .innerJoin(booking, eq(booking.customerId, customer.id))
    .where(
      and(
        eq(customer.businessId, businessId),
        q
          ? or(
              sql`${customer.name} ilike ${likeText(q)}`,
              sql`${customer.email} ilike ${likeText(q)}`,
              sql`${customer.phone} ilike ${likeText(q)}`,
            )
          : undefined,
      ),
    )
    .groupBy(customer.id)
    .having(sql`count(*) filter (where ${booking.status} <> 'expired') > 0`)
    .orderBy(
      desc(
        sql`max(${booking.startsAt}) filter (where ${booking.status} <> 'expired')`,
      ),
      asc(customer.name),
    )
    .limit(limit + 1)
    .offset(offset);
  return {
    rows: rows
      .map((r) => ({
        ...r,
        lastBooked: r.lastBooked ? new Date(r.lastBooked) : null,
      }))
      .slice(0, limit),
    more: rows.length > limit,
  };
}

export type CustomerRow = Awaited<
  ReturnType<typeof listCustomers>
>["rows"][number];

/** One customer of this business, or null. */
export async function getCustomer(businessId: string, customerId: string) {
  if (!isUuid(customerId)) return null;
  const [row] = await db
    .select({
      id: customer.id,
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
    })
    .from(customer)
    .where(
      and(eq(customer.id, customerId), eq(customer.businessId, businessId)),
    );
  return row ?? null;
}
