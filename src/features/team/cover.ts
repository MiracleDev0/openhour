import "server-only";
// When someone can't work a stretch of time (suspended, or leaving), their
// bookings in it go to a free colleague at the same time where possible, and
// the rest are cancelled with the apology email that offers other times.
import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";
import { FAR_FUTURE } from "@/core/suspension";
import { instantToWallClock } from "@/core/time";
import {
  getAvailability,
  getBookableService,
  getBookingBusiness,
  type BookableService,
} from "@/features/booking/queries";
import { db } from "@/server/db";
import { booking, customer, service } from "@/server/db/schema";
import { cancelBooking, reassignBooking } from "@/server/booking";
import { paystack } from "@/server/paystack";
import { sendDueRefunds } from "@/server/payments";

export type CoverStep = {
  bookingId: string;
  startsAt: Date;
  serviceName: string;
  customerName: string;
  /** Who takes it over; null means it's cancelled. */
  to: { id: string; name: string } | null;
};

type Away = {
  slug: string;
  staffId: string;
  from: Date;
  /** null: no end, as with a suspension until it's lifted. */
  until: Date | null;
  now?: Date;
};

/**
 * What would happen to each of the person's bookings in the period. Nothing
 * changes; `applyCover` does it.
 */
export async function planCover({
  slug,
  staffId,
  from,
  until,
  now = new Date(),
}: Away): Promise<CoverStep[]> {
  const biz = await getBookingBusiness(slug);
  if (!biz) return [];
  const start = from > now ? from : now;
  const rows = await db
    .select({
      bookingId: booking.id,
      serviceId: booking.serviceId,
      startsAt: booking.startsAt,
      serviceName: service.name,
      customerName: booking.customerName,
    })
    .from(booking)
    .innerJoin(service, eq(service.id, booking.serviceId))
    .innerJoin(customer, eq(customer.id, booking.customerId))
    .where(
      and(
        eq(booking.businessId, biz.id),
        eq(booking.staffId, staffId),
        inArray(booking.status, ["held", "confirmed"]),
        gte(booking.startsAt, start),
        lt(booking.startsAt, until ?? FAR_FUTURE),
      ),
    )
    .orderBy(asc(booking.startsAt));

  // Free at exactly that time, with no notice or advance limit: the business
  // is arranging this, not a customer picking a slot.
  const policy = { ...biz, minNoticeMin: 0, maxAdvanceDays: 3650 };
  const services = new Map<string, BookableService | null>();
  const plan: CoverStep[] = [];
  for (const { serviceId, ...b } of rows) {
    if (!services.has(serviceId))
      services.set(serviceId, await getBookableService(biz.id, serviceId));
    const svc = services.get(serviceId);
    const others = svc?.team.filter((s) => s.id !== staffId) ?? [];
    let to: CoverStep["to"] = null;
    if (svc && others.length) {
      const [day] = await getAvailability({
        biz: policy,
        svc: { ...svc, team: others },
        staffId: null,
        from: instantToWallClock(b.startsAt, biz.timezone).date,
        days: 1,
        now,
      });
      const slot = day?.slots.find(
        (s) => s.start.getTime() === b.startsAt.getTime(),
      );
      // In team order, so the same colleague tends to take over each time.
      const who = slot && others.find((s) => slot.staffIds.includes(s.id));
      if (who) to = { id: who.id, name: who.displayName };
    }
    plan.push({ ...b, to });
  }
  return plan;
}

/**
 * Carries out the plan, worked out again so it reflects bookings made since
 * the preview. A colleague who has been booked in the meantime means that
 * booking is cancelled instead.
 */
export async function applyCover(
  away: Away & {
    businessId: string;
    actor: { type: "owner" | "manager" | "staff"; id: string };
    /** Shown to the customer in the apology email. */
    reason: string;
  },
): Promise<{ moved: number; cancelled: number }> {
  const plan = await planCover(away);
  let moved = 0;
  let cancelled = 0;
  for (const step of plan) {
    if (step.to) {
      const done = await reassignBooking(db, {
        bookingId: step.bookingId,
        businessId: away.businessId,
        toStaffId: step.to.id,
        actor: away.actor,
      });
      if (done.ok) {
        moved++;
        continue;
      }
    }
    const result = await cancelBooking(db, {
      bookingId: step.bookingId,
      businessId: away.businessId,
      actor: away.actor,
      reason: away.reason,
      refundDeposit: true,
    });
    if (!result.ok) continue;
    cancelled++;
    if (result.refundKobo) {
      try {
        await sendDueRefunds(db, paystack, step.bookingId);
      } catch (error) {
        // Still refund_due: the refund-deposit job tries again.
        console.error("refund failed; will retry", {
          bookingId: step.bookingId,
          error,
        });
      }
    }
  }
  return { moved, cancelled };
}
