import "server-only";
import { createHash } from "node:crypto";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  or,
  sql,
  ne,
} from "drizzle-orm";
import { computeAvailability, type DayAvailability } from "@/core/availability";
import { fromRules } from "@/core/hours";
import { addDays, wallClockToInstant, type PlainDate } from "@/core/time";
import { isUuid } from "@/features/business/queries";
import { changeTerms } from "@/core/cancellation";
import {
  isSuspendedAt,
  suspensionOf,
  suspensionPeriod,
} from "@/core/suspension";
import { db } from "@/server/db";
import {
  availabilityRule,
  booking,
  business,
  customer,
  organization,
  payment,
  service,
  staff,
  staffService,
  timeOff,
} from "@/server/db/schema";

export const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

/** A business's booking settings, by link. Fresh every time: booking needs current rules. */
export async function getBookingBusiness(slug: string) {
  const [row] = await db
    .select({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      phone: business.phone,
      address: business.address,
      timezone: business.timezone,
      slotIntervalMin: business.slotIntervalMin,
      minNoticeMin: business.minNoticeMin,
      maxAdvanceDays: business.maxAdvanceDays,
      cancelWindowHours: business.cancelWindowHours,
      isDemo: business.isDemo,
    })
    .from(organization)
    .innerJoin(business, eq(business.id, organization.id))
    .where(eq(organization.slug, slug));
  return row ?? null;
}

export type BookingBusiness = NonNullable<
  Awaited<ReturnType<typeof getBookingBusiness>>
>;

/**
 * A bookable service and the active staff who do it, in display order.
 * Someone suspended until further notice is left out; a suspension with an
 * end date only blocks its period, so they can still be booked for after.
 */
export async function getBookableService(
  businessId: string,
  serviceId: string,
) {
  if (!isUuid(serviceId)) return null;
  const [row] = await db
    .select()
    .from(service)
    .where(
      and(
        eq(service.id, serviceId),
        eq(service.businessId, businessId),
        eq(service.active, true),
      ),
    );
  if (!row) return null;
  const rows = await db
    .select({
      id: staff.id,
      displayName: staff.displayName,
      suspendedFrom: staff.suspendedFrom,
      suspendedUntil: staff.suspendedUntil,
    })
    .from(staffService)
    .innerJoin(staff, eq(staff.id, staffService.staffId))
    .where(and(eq(staffService.serviceId, serviceId), eq(staff.active, true)))
    .orderBy(asc(staff.position), asc(staff.createdAt));
  const now = new Date();
  const team = rows
    .map(({ suspendedFrom, suspendedUntil, ...s }) => ({
      ...s,
      suspension: suspensionOf({ suspendedFrom, suspendedUntil }),
    }))
    .filter((s) => !(isSuspendedAt(s.suspension, now) && !s.suspension?.until));
  return { ...row, team };
}

export type BookableService = NonNullable<
  Awaited<ReturnType<typeof getBookableService>>
>;

/**
 * Free start times for a service over whole days, for one staff member or
 * anyone who does it. Reads hours, time off and bookings straight from the
 * database so the answer is current.
 */
export async function getAvailability({
  biz,
  svc,
  staffId,
  from,
  days,
  now = new Date(),
  ignoreBookingId,
}: {
  biz: BookingBusiness;
  svc: BookableService;
  /** null for anyone. */
  staffId: string | null;
  from: PlainDate;
  days: number;
  now?: Date;
  /** A booking being moved: its own time doesn't count as taken. */
  ignoreBookingId?: string;
}): Promise<DayAvailability[]> {
  const to = addDays(from, days - 1);
  const team = staffId ? svc.team.filter((s) => s.id === staffId) : svc.team;
  const ids = team.map((s) => s.id);
  if (!ids.length) {
    return computeAvailability({
      zone: biz.timezone,
      from,
      to,
      now,
      service: svc,
      policy: biz,
      staff: [],
    });
  }

  // Widen by a day each side so buffers and time off at the edges count.
  const windowStart = wallClockToInstant(addDays(from, -1), 0, biz.timezone);
  const windowEnd = wallClockToInstant(addDays(to, 1), 1440, biz.timezone);
  const window = `[${windowStart.toISOString()},${windowEnd.toISOString()})`;

  const [rules, off, busy] = await Promise.all([
    db
      .select({
        staffId: availabilityRule.staffId,
        weekday: availabilityRule.weekday,
        startMin: availabilityRule.startMin,
        endMin: availabilityRule.endMin,
      })
      .from(availabilityRule)
      .where(inArray(availabilityRule.staffId, ids)),
    db
      .select({ staffId: timeOff.staffId, period: timeOff.period })
      .from(timeOff)
      .where(
        and(
          inArray(timeOff.staffId, ids),
          sql`${timeOff.period} && ${window}::tstzrange`,
        ),
      ),
    db
      .select({ staffId: booking.staffId, blocked: booking.blocked })
      .from(booking)
      .where(
        and(
          inArray(booking.staffId, ids),
          sql`${booking.blocked} && ${window}::tstzrange`,
          ignoreBookingId ? ne(booking.id, ignoreBookingId) : undefined,
          or(
            eq(booking.status, "confirmed"),
            and(
              eq(booking.status, "held"),
              or(isNull(booking.holdExpiresAt), gt(booking.holdExpiresAt, now)),
            ),
          ),
        ),
      ),
  ]);

  return computeAvailability({
    zone: biz.timezone,
    from,
    to,
    now,
    service: svc,
    policy: biz,
    staff: team.map((s) => ({
      staffId: s.id,
      hours: fromRules(rules.filter((r) => r.staffId === s.id)),
      timeOff: [
        ...off.filter((t) => t.staffId === s.id).map((t) => t.period),
        ...(s.suspension ? [suspensionPeriod(s.suspension)] : []),
      ],
      busy: busy.filter((b) => b.staffId === s.id).map((b) => b.blocked),
    })),
  });
}

/** A booking by its private link token, with what the confirmation page shows. */
export async function getBookingByToken(slug: string, token: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const [row] = await db
    .select({
      id: booking.id,
      businessId: booking.businessId,
      serviceId: booking.serviceId,
      staffId: booking.staffId,
      status: booking.status,
      holdExpiresAt: booking.holdExpiresAt,
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      priceKobo: booking.priceKobo,
      depositKobo: booking.depositKobo,
      serviceName: service.name,
      staffName: staff.displayName,
      customerName: booking.customerName,
      customerEmail: customer.email,
      businessName: organization.name,
      businessSlug: organization.slug,
      businessPhone: business.phone,
      businessAddress: business.address,
      timezone: business.timezone,
      cancelWindowHours: business.cancelWindowHours,
      isDemo: business.isDemo,
      emailCustomer: booking.emailCustomer,
    })
    .from(booking)
    .innerJoin(service, eq(service.id, booking.serviceId))
    .innerJoin(staff, eq(staff.id, booking.staffId))
    .innerJoin(customer, eq(customer.id, booking.customerId))
    .innerJoin(organization, eq(organization.id, booking.businessId))
    .innerJoin(business, eq(business.id, booking.businessId))
    .where(
      and(
        eq(booking.manageTokenHash, hashToken(token)),
        eq(organization.slug, slug),
      ),
    );
  if (!row) return null;
  // The payment that tells the booking's story: a settled one if any, else the latest.
  const payments = await db
    .select({
      reference: payment.reference,
      status: payment.status,
      amountKobo: payment.amountKobo,
    })
    .from(payment)
    .where(eq(payment.bookingId, row.id))
    .orderBy(desc(payment.createdAt));
  const settled = payments.find(
    (p) => p.status !== "pending" && p.status !== "failed",
  );
  const holdRunning =
    row.status === "held" &&
    !!row.holdExpiresAt &&
    row.holdExpiresAt.getTime() > Date.now();
  const shown = settled ?? payments[0] ?? null;
  // What the customer may still do online, by the business's rules.
  const terms = changeTerms({
    startsAt: row.startsAt,
    now: new Date(),
    windowHours: row.cancelWindowHours,
    paidKobo: shown?.status === "success" ? shown.amountKobo : 0,
  });
  return { ...row, holdRunning, payment: shown, terms };
}

export type BookingByToken = NonNullable<
  Awaited<ReturnType<typeof getBookingByToken>>
>;

/**
 * Held and confirmed bookings from `from` onwards, soonest first, for the
 * dashboard. Pass a staff id to see only theirs.
 */
export async function getUpcomingBookings({
  businessId,
  from,
  until,
  staffId,
  limit = 50,
}: {
  businessId: string;
  from: Date;
  until?: Date;
  staffId?: string;
  limit?: number;
}) {
  return db
    .select({
      id: booking.id,
      status: booking.status,
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      priceKobo: booking.priceKobo,
      serviceName: service.name,
      staffName: staff.displayName,
      customerName: booking.customerName,
      customerPhone: customer.phone,
    })
    .from(booking)
    .innerJoin(service, eq(service.id, booking.serviceId))
    .innerJoin(staff, eq(staff.id, booking.staffId))
    .innerJoin(customer, eq(customer.id, booking.customerId))
    .where(
      and(
        eq(booking.businessId, businessId),
        // Holds count only while they run; a lapsed one is about to expire.
        or(
          eq(booking.status, "confirmed"),
          and(
            eq(booking.status, "held"),
            gt(booking.holdExpiresAt, new Date()),
          ),
        ),
        gt(booking.endsAt, from),
        until ? sql`${booking.startsAt} < ${until}` : undefined,
        staffId ? eq(booking.staffId, staffId) : undefined,
      ),
    )
    .orderBy(asc(booking.startsAt))
    .limit(limit);
}

export type UpcomingBooking = Awaited<
  ReturnType<typeof getUpcomingBookings>
>[number];
