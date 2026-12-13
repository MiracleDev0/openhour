import "server-only";
// Writing a booking. Kept apart from the Server Action so the race test can
// call it directly, many times at once, against a real database.
//
// Correctness doesn't depend on checking availability first: the
// booking_no_overlap exclusion constraint refuses a second held or confirmed
// booking for the same person and time, and the unique idempotency key makes
// a retried request find the first booking instead of making another.
import { and, eq, lte, sql } from "drizzle-orm";
import { transition, type BookingStatus } from "@/core/booking-state";
import type { Database } from "./db";
import { emit } from "./jobs/client";
import { announceBooking } from "./realtime";
import {
  booking,
  bookingEvent,
  customer,
  payment,
  service,
  staff,
} from "./db/schema";

const MINUTE = 60_000;

export type BookSlotInput = {
  businessId: string;
  staffId: string;
  service: {
    id: string;
    durationMin: number;
    bufferBeforeMin: number;
    bufferAfterMin: number;
    priceKobo: number;
    depositKobo: number;
  };
  start: Date;
  /** Email is null for someone booked at the desk who didn't give one. */
  customer: { name: string; email: string | null; phone: string };
  /** Who made it, when not the customer: the owner or staff, at the desk. */
  actor?: { type: "owner" | "manager" | "staff"; id: string };
  /** "confirmed" when nothing is owed; "held" while a deposit is paid. */
  status: Extract<BookingStatus, "held" | "confirmed">;
  /** For held bookings: when the hold runs out. */
  holdExpiresAt?: Date;
  manageTokenHash: string;
  idempotencyKey: string;
  /** Recorded in the booking's history. */
  source: Record<string, unknown>;
  /** False when the customer isn't to be emailed (a demo booking over its cap). */
  emailCustomer?: boolean;
  now?: Date;
};

export type BookSlotResult =
  | { ok: true; bookingId: string; duplicate: boolean }
  | { ok: false; reason: "taken" };

/** Postgres error code, looking through Drizzle's wrapper. */
function pgCode(error: unknown): { code?: string; constraint?: string } {
  const cause = (error as { cause?: unknown })?.cause ?? error;
  return (cause ?? {}) as { code?: string; constraint?: string };
}

/** Holds whose time ran out stop blocking the slot, even if the timer is late (plan §7.2). */
export async function expireLapsedHolds(
  tx: Parameters<Parameters<Database["transaction"]>[0]>[0],
  staffId: string,
  now: Date,
) {
  const lapsed = await tx
    .update(booking)
    .set({ status: "expired" })
    .where(
      and(
        eq(booking.staffId, staffId),
        eq(booking.status, "held"),
        lte(booking.holdExpiresAt, now),
      ),
    )
    .returning({ id: booking.id });
  if (!lapsed.length) return;
  const move = transition("held", "expire");
  if (!move.ok) return;
  await tx.insert(bookingEvent).values(
    lapsed.map((b) => ({
      bookingId: b.id,
      type: "expired",
      fromStatus: move.from,
      toStatus: move.to,
      actorType: "system",
      data: { reason: "hold ran out" },
    })),
  );
}

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Person = { name: string; phone: string };

/** Customers are one per email per business; the latest name and phone win. */
async function customerByEmail(
  tx: Tx,
  businessId: string,
  c: Person & { email: string },
) {
  await tx
    .insert(customer)
    .values({ businessId, ...c })
    .onConflictDoNothing();
  const [person] = await tx
    .update(customer)
    .set({ name: c.name, phone: c.phone })
    .where(
      and(
        eq(customer.businessId, businessId),
        sql`lower(${customer.email}) = ${c.email}`,
      ),
    )
    .returning({ id: customer.id });
  return person;
}

/**
 * Without an email, the same name and phone number is the same person, so a
 * regular who walks in again keeps one record. Anyone else is new.
 */
async function customerByNameAndPhone(tx: Tx, businessId: string, c: Person) {
  const digits = (v: unknown) => sql`regexp_replace(${v}, '[^0-9]', '', 'g')`;
  const [known] = await tx
    .select({ id: customer.id })
    .from(customer)
    .where(
      and(
        eq(customer.businessId, businessId),
        sql`lower(${customer.name}) = lower(${c.name})`,
        sql`${digits(customer.phone)} = ${digits(c.phone)}`,
      ),
    )
    .orderBy(sql`${customer.updatedAt} desc`)
    .limit(1);
  if (known) return known;
  const [created] = await tx
    .insert(customer)
    .values({ businessId, ...c, email: null })
    .returning({ id: customer.id });
  return created;
}

export async function bookSlot(
  db: Database,
  input: BookSlotInput,
): Promise<BookSlotResult> {
  const now = input.now ?? new Date();
  const { service: svc, start } = input;
  const ends = new Date(start.getTime() + svc.durationMin * MINUTE);
  const email = input.customer.email?.trim().toLowerCase() || null;

  try {
    const bookingId = await db.transaction(async (tx) => {
      await expireLapsedHolds(tx, input.staffId, now);

      const person = email
        ? await customerByEmail(tx, input.businessId, {
            ...input.customer,
            email,
          })
        : await customerByNameAndPhone(tx, input.businessId, input.customer);

      const [created] = await tx
        .insert(booking)
        .values({
          businessId: input.businessId,
          staffId: input.staffId,
          serviceId: svc.id,
          customerId: person.id,
          customerName: input.customer.name,
          startsAt: start,
          endsAt: ends,
          blocked: {
            start: new Date(start.getTime() - svc.bufferBeforeMin * MINUTE),
            end: new Date(ends.getTime() + svc.bufferAfterMin * MINUTE),
          },
          status: input.status,
          holdExpiresAt: input.status === "held" ? input.holdExpiresAt : null,
          priceKobo: svc.priceKobo,
          depositKobo: svc.depositKobo,
          manageTokenHash: input.manageTokenHash,
          idempotencyKey: input.idempotencyKey,
          emailCustomer: input.emailCustomer ?? true,
        })
        .returning({ id: booking.id });

      await tx.insert(bookingEvent).values({
        bookingId: created.id,
        type: "created",
        toStatus: input.status,
        actorType: input.actor?.type ?? "customer",
        actorId: input.actor?.id ?? person.id,
        data: input.source,
      });
      return created.id;
    });
    await announceBooking(db, bookingId, "new");
    return { ok: true, bookingId, duplicate: false };
  } catch (error) {
    const pg = pgCode(error);
    if (pg.code === "23P01") return { ok: false, reason: "taken" };
    if (pg.code === "23505" && pg.constraint === "booking_idempotency_unique") {
      const [existing] = await db
        .select({ id: booking.id })
        .from(booking)
        .where(
          and(
            eq(booking.businessId, input.businessId),
            eq(booking.idempotencyKey, input.idempotencyKey),
          ),
        );
      if (existing)
        return { ok: true, bookingId: existing.id, duplicate: true };
    }
    throw error;
  }
}

/**
 * The hold timer's job: expire one booking if it's still held and its time
 * has run out. Does nothing if it was paid, cancelled or already expired.
 */
export async function expireHoldIfStillHeld(
  db: Database,
  bookingId: string,
  now = new Date(),
): Promise<boolean> {
  const expired = await db.transaction(async (tx) => {
    const [lapsed] = await tx
      .update(booking)
      .set({ status: "expired" })
      .where(
        and(
          eq(booking.id, bookingId),
          eq(booking.status, "held"),
          lte(booking.holdExpiresAt, now),
        ),
      )
      .returning({ id: booking.id });
    if (!lapsed) return false;
    const move = transition("held", "expire");
    if (!move.ok) return false;
    await tx.insert(bookingEvent).values({
      bookingId,
      type: "expired",
      fromStatus: move.from,
      toStatus: move.to,
      actorType: "system",
      data: { reason: "hold ran out", via: "timer" },
    });
    return true;
  });
  if (expired) await announceBooking(db, bookingId, "updated");
  return expired;
}

export type CancelResult =
  | { ok: true; refundKobo?: number; keptKobo?: number }
  | { ok: false; reason: string };

/**
 * Cancels a held or confirmed booking and records who did it and why. With
 * refundDeposit, a paid deposit is marked refund_due in the same transaction;
 * sendDueRefunds (payments.ts) sends it. The cancellation email goes out, and
 * the reminder is called off, once the change is committed.
 */
export async function cancelBooking(
  db: Database,
  input: {
    bookingId: string;
    /** The booking must belong to this business. */
    businessId: string;
    actor: {
      type: "customer" | "owner" | "manager" | "staff" | "system";
      id?: string;
    };
    reason?: string;
    refundDeposit?: boolean;
    /** The customer cancelled inside the window: a paid deposit is kept. */
    keepDeposit?: boolean;
  },
): Promise<CancelResult> {
  // Only a confirmed booking was ever announced to the team.
  let wasConfirmed = false;
  const result = await db.transaction(async (tx): Promise<CancelResult> => {
    const [b] = await tx
      .select({ status: booking.status })
      .from(booking)
      .where(
        and(
          eq(booking.id, input.bookingId),
          eq(booking.businessId, input.businessId),
        ),
      )
      .for("update");
    if (!b) return { ok: false, reason: "That booking doesn't exist." };
    const move = transition(b.status, "cancel");
    if (!move.ok) return { ok: false, reason: move.reason };
    wasConfirmed = move.from === "confirmed";
    await tx
      .update(booking)
      .set({ status: move.to, holdExpiresAt: null })
      .where(eq(booking.id, input.bookingId));
    await tx.insert(bookingEvent).values({
      bookingId: input.bookingId,
      type: "cancelled",
      fromStatus: move.from,
      toStatus: move.to,
      actorType: input.actor.type,
      actorId: input.actor.id,
      data: input.reason ? { reason: input.reason } : null,
    });
    if (input.keepDeposit) {
      const [kept] = await tx
        .select({
          total: sql<number>`coalesce(sum(${payment.amountKobo}), 0)::int`,
        })
        .from(payment)
        .where(
          and(
            eq(payment.bookingId, input.bookingId),
            eq(payment.status, "success"),
          ),
        );
      return kept.total ? { ok: true, keptKobo: kept.total } : { ok: true };
    }
    if (!input.refundDeposit) return { ok: true };

    const paid = await tx
      .update(payment)
      .set({ status: "refund_due" })
      .where(
        and(
          eq(payment.bookingId, input.bookingId),
          eq(payment.status, "success"),
        ),
      )
      .returning({
        reference: payment.reference,
        amountKobo: payment.amountKobo,
      });
    if (!paid.length) return { ok: true };
    const refundKobo = paid.reduce((t, p) => t + p.amountKobo, 0);
    await tx.insert(bookingEvent).values({
      bookingId: input.bookingId,
      type: "refund_due",
      actorType: input.actor.type,
      actorId: input.actor.id,
      data: { reason: "booking cancelled", amountKobo: refundKobo },
    });
    return { ok: true, refundKobo };
  });
  if (result.ok) {
    await emit({
      name: "booking/cancelled",
      data: {
        bookingId: input.bookingId,
        refundKobo: result.refundKobo,
        keptKobo: result.keptKobo,
      },
    });
    if (wasConfirmed)
      await emit({
        name: "booking/team",
        data: {
          bookingId: input.bookingId,
          kind: "cancelled",
          byUserId:
            input.actor.type === "customer" ? undefined : input.actor.id,
        },
      });
    await announceBooking(db, input.bookingId, "updated");
  }
  return result;
}

export type Outcome = "complete" | "mark_no_show";

/**
 * Records how a confirmed appointment went: it happened, or the customer
 * didn't come. Only once it has started, and, for staff, only their own.
 */
export async function markBooking(
  db: Database,
  input: {
    bookingId: string;
    businessId: string;
    outcome: Outcome;
    actor: { type: "owner" | "manager" | "staff"; id: string };
    /** Set for staff: they can only mark their own bookings. */
    staffId?: string;
    now?: Date;
  },
): Promise<CancelResult> {
  const now = input.now ?? new Date();
  const result = await db.transaction(async (tx): Promise<CancelResult> => {
    const [b] = await tx
      .select({
        status: booking.status,
        staffId: booking.staffId,
        startsAt: booking.startsAt,
      })
      .from(booking)
      .where(
        and(
          eq(booking.id, input.bookingId),
          eq(booking.businessId, input.businessId),
        ),
      )
      .for("update");
    if (!b || (input.staffId && b.staffId !== input.staffId))
      return { ok: false, reason: "That booking doesn't exist." };
    const move = transition(b.status, input.outcome);
    if (!move.ok) return { ok: false, reason: move.reason };
    if (b.startsAt > now)
      return {
        ok: false,
        reason: "You can mark this once the appointment has started.",
      };
    await tx
      .update(booking)
      .set({ status: move.to })
      .where(eq(booking.id, input.bookingId));
    await tx.insert(bookingEvent).values({
      bookingId: input.bookingId,
      type: move.to,
      fromStatus: move.from,
      toStatus: move.to,
      actorType: input.actor.type,
      actorId: input.actor.id,
    });
    return { ok: true };
  });
  if (result.ok) await announceBooking(db, input.bookingId, "updated");
  return result;
}

export type RescheduleResult =
  | { ok: true }
  | { ok: false; reason: "taken" | "not_allowed"; message?: string };

/**
 * Moves a confirmed booking to a new start time, keeping its length, staff
 * member and deposit. The exclusion constraint decides if the new time is
 * free, exactly as for a new booking; the booking's own old time doesn't get
 * in its way because it's the same row. A fresh confirmation is emailed, and
 * the reminder follows the new time.
 */
export async function rescheduleBooking(
  db: Database,
  input: {
    bookingId: string;
    businessId: string;
    start: Date;
    actor: { type: "customer" | "owner" | "manager" | "staff"; id?: string };
  },
): Promise<RescheduleResult> {
  let was: { startsAt: Date; endsAt: Date } | null = null;
  try {
    const result = await db.transaction(
      async (tx): Promise<RescheduleResult> => {
        const [b] = await tx
          .select({
            status: booking.status,
            staffId: booking.staffId,
            startsAt: booking.startsAt,
            endsAt: booking.endsAt,
            bufferBeforeMin: service.bufferBeforeMin,
            bufferAfterMin: service.bufferAfterMin,
          })
          .from(booking)
          .innerJoin(service, eq(service.id, booking.serviceId))
          .where(
            and(
              eq(booking.id, input.bookingId),
              eq(booking.businessId, input.businessId),
            ),
          )
          .for("update", { of: booking });
        if (!b || b.status !== "confirmed")
          return {
            ok: false,
            reason: "not_allowed",
            message: "Only a confirmed booking can be moved.",
          };
        if (b.startsAt.getTime() === input.start.getTime()) return { ok: true };
        was = { startsAt: b.startsAt, endsAt: b.endsAt };
        await expireLapsedHolds(tx, b.staffId, new Date());
        const length = b.endsAt.getTime() - b.startsAt.getTime();
        const ends = new Date(input.start.getTime() + length);
        await tx
          .update(booking)
          .set({
            startsAt: input.start,
            endsAt: ends,
            blocked: {
              start: new Date(
                input.start.getTime() - b.bufferBeforeMin * MINUTE,
              ),
              end: new Date(ends.getTime() + b.bufferAfterMin * MINUTE),
            },
          })
          .where(eq(booking.id, input.bookingId));
        await tx.insert(bookingEvent).values({
          bookingId: input.bookingId,
          type: "rescheduled",
          actorType: input.actor.type,
          actorId: input.actor.id,
          data: {
            from: b.startsAt.toISOString(),
            to: input.start.toISOString(),
          },
        });
        return { ok: true };
      },
    );
    if (result.ok && was) {
      await emit({
        name: "booking/rescheduled",
        data: {
          bookingId: input.bookingId,
          startsAt: input.start.toISOString(),
        },
      });
      await emit({
        name: "booking/team",
        data: {
          bookingId: input.bookingId,
          kind: "moved",
          movedFrom: (was as { startsAt: Date }).startsAt.toISOString(),
          startsAt: input.start.toISOString(),
          byUserId:
            input.actor.type === "customer" ? undefined : input.actor.id,
        },
      });
      await announceBooking(db, input.bookingId, "updated", was);
    }
    return result;
  } catch (error) {
    if (pgCode(error).code === "23P01") return { ok: false, reason: "taken" };
    throw error;
  }
}

export type ReassignResult =
  { ok: true } | { ok: false; reason: "taken" | "not_allowed" };

/**
 * Hands a booking to another staff member at the same time, as when the
 * person it was with is suspended. The exclusion constraint decides whether
 * the colleague is free, exactly as for a new booking. A confirmed booking's
 * customer is emailed about the change; a hold that's still being paid for
 * just carries on, and its confirmation names the new person.
 */
export async function reassignBooking(
  db: Database,
  input: {
    bookingId: string;
    businessId: string;
    toStaffId: string;
    actor: { type: "owner" | "manager" | "staff"; id: string };
  },
): Promise<ReassignResult> {
  try {
    const result = await db.transaction(
      async (tx): Promise<ReassignResult & { notify?: string }> => {
        const [b] = await tx
          .select({
            status: booking.status,
            staffId: booking.staffId,
            fromName: staff.displayName,
          })
          .from(booking)
          .innerJoin(staff, eq(staff.id, booking.staffId))
          .where(
            and(
              eq(booking.id, input.bookingId),
              eq(booking.businessId, input.businessId),
            ),
          )
          .for("update", { of: booking });
        if (!b || (b.status !== "confirmed" && b.status !== "held"))
          return { ok: false, reason: "not_allowed" };
        if (b.staffId === input.toStaffId) return { ok: true };
        const [to] = await tx
          .select({ name: staff.displayName })
          .from(staff)
          .where(
            and(
              eq(staff.id, input.toStaffId),
              eq(staff.businessId, input.businessId),
            ),
          );
        if (!to) return { ok: false, reason: "not_allowed" };
        await expireLapsedHolds(tx, input.toStaffId, new Date());
        await tx
          .update(booking)
          .set({ staffId: input.toStaffId })
          .where(eq(booking.id, input.bookingId));
        await tx.insert(bookingEvent).values({
          bookingId: input.bookingId,
          type: "reassigned",
          actorType: input.actor.type,
          actorId: input.actor.id,
          data: { from: b.fromName, to: to.name },
        });
        return {
          ok: true,
          notify: b.status === "confirmed" ? b.fromName : undefined,
        };
      },
    );
    if (!result.ok) return result;
    if (result.notify) {
      await emit({
        name: "booking/reassigned",
        data: { bookingId: input.bookingId, fromStaffName: result.notify },
      });
      await emit({
        name: "booking/team",
        data: {
          bookingId: input.bookingId,
          byUserId: input.actor.id,
          reassignedFrom: result.notify,
        },
      });
    }
    await announceBooking(db, input.bookingId, "updated");
    return { ok: true };
  } catch (error) {
    if (pgCode(error).code === "23P01") return { ok: false, reason: "taken" };
    throw error;
  }
}
