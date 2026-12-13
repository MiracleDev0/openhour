// The double-booking guarantee (docs/plan.md §7.1), proved against a real
// Postgres: many requests for one slot at the same moment, exactly one wins.
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  bookSlot,
  expireHoldIfStillHeld,
  reassignBooking,
  rescheduleBooking,
  type BookSlotInput,
} from "@/server/booking";
import type { Database } from "@/server/db";
import * as schema from "@/server/db/schema";

const {
  booking,
  bookingEvent,
  business,
  customer,
  organization,
  service,
  staff,
} = schema;

const url = process.env.DATABASE_URL;
const pool = url ? new Pool({ connectionString: url, max: 30 }) : null;
const db = pool ? (drizzle(pool, { schema }) as Database) : null;

const businessId = randomUUID();
let ada = "";
let bola = "";
let svc: BookSlotInput["service"];

// A day a year ahead, in a business of its own, so nothing else can clash.
const day = new Date(Date.UTC(new Date().getUTCFullYear() + 1, 0, 4));
const at = (hh: number, mm = 0) =>
  new Date(Date.UTC(day.getUTCFullYear(), 0, 4, hh - 1, mm)); // Lagos is UTC+1

let n = 0;
const attempt = (
  over: Partial<BookSlotInput> & { start: Date },
): BookSlotInput => {
  n += 1;
  return {
    businessId,
    staffId: ada,
    service: svc,
    customer: {
      name: `Customer ${n}`,
      email: `race-${n}@example.com`,
      phone: "0803 123 4567",
    },
    status: "confirmed",
    manageTokenHash: randomUUID(),
    idempotencyKey: randomUUID(),
    source: { via: "race-test" },
    ...over,
  };
};

describe.skipIf(!db)("booking against a real database", () => {
  beforeAll(async () => {
    await db!.insert(organization).values({
      id: businessId,
      name: "Race Test",
      slug: `race-test-${businessId.slice(0, 8)}`,
    });
    await db!.insert(business).values({ id: businessId });
    const [a, b] = await db!
      .insert(staff)
      .values([
        { businessId, displayName: "Ada" },
        { businessId, displayName: "Bola" },
      ])
      .returning({ id: staff.id });
    ada = a.id;
    bola = b.id;
    const [s] = await db!
      .insert(service)
      .values({
        businessId,
        name: "Braids",
        durationMin: 60,
        priceKobo: 2_000_000,
        bufferAfterMin: 15,
      })
      .returning();
    svc = s;
  });

  afterAll(async () => {
    if (!db) return;
    await db.delete(booking).where(eq(booking.businessId, businessId));
    await db.delete(customer).where(eq(customer.businessId, businessId));
    await db.delete(organization).where(eq(organization.id, businessId));
    await pool!.end();
  });

  it("lets exactly one of 25 simultaneous bookings for the same time through", async () => {
    const results = await Promise.all(
      Array.from({ length: 25 }, () =>
        bookSlot(db!, attempt({ start: at(10) })),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.reason === "taken")).toHaveLength(
      24,
    );

    const rows = await db!
      .select({ id: booking.id })
      .from(booking)
      .where(and(eq(booking.staffId, ada), eq(booking.startsAt, at(10))));
    expect(rows).toHaveLength(1);
  });

  it("refuses a time that overlaps, including the clean-up after", async () => {
    // 10:00–11:00 is taken, with 15 minutes' clean-up to 11:15.
    expect(await bookSlot(db!, attempt({ start: at(10, 30) }))).toEqual({
      ok: false,
      reason: "taken",
    });
    expect(await bookSlot(db!, attempt({ start: at(11) }))).toEqual({
      ok: false,
      reason: "taken",
    });
    expect((await bookSlot(db!, attempt({ start: at(11, 15) }))).ok).toBe(true);
  });

  it("lets two people be booked at the same time", async () => {
    const result = await bookSlot(
      db!,
      attempt({ start: at(10), staffId: bola }),
    );
    expect(result.ok).toBe(true);
  });

  it("turns a retried request into the same booking, even all at once", async () => {
    const same = attempt({ start: at(15) });
    const results = await Promise.all(
      Array.from({ length: 10 }, () => bookSlot(db!, same)),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    const ids = new Set(results.map((r) => (r.ok ? r.bookingId : "")));
    expect(ids.size).toBe(1);
    expect(results.filter((r) => r.ok && !r.duplicate)).toHaveLength(1);
  });

  it("frees a slot whose hold ran out, even before the timer fires", async () => {
    const start = at(16, 30);
    const held = await bookSlot(
      db!,
      attempt({
        start,
        status: "held",
        holdExpiresAt: new Date(Date.now() - 60_000),
        now: new Date(Date.now() - 11 * 60_000),
      }),
    );
    expect(held.ok).toBe(true);

    const result = await bookSlot(db!, attempt({ start }));
    expect(result.ok).toBe(true);

    const [old] = await db!
      .select({ status: booking.status })
      .from(booking)
      .where(eq(booking.id, held.ok ? held.bookingId : ""));
    expect(old.status).toBe("expired");
    const history = await db!
      .select({ type: bookingEvent.type, to: bookingEvent.toStatus })
      .from(bookingEvent)
      .where(eq(bookingEvent.bookingId, held.ok ? held.bookingId : ""));
    expect(history).toEqual(
      expect.arrayContaining([{ type: "expired", to: "expired" }]),
    );
  });

  it("keeps a slot whose hold is still running", async () => {
    const start = at(7);
    const held = await bookSlot(
      db!,
      attempt({
        start,
        status: "held",
        holdExpiresAt: new Date(Date.now() + 10 * 60_000),
      }),
    );
    expect(held.ok).toBe(true);
    expect(await bookSlot(db!, attempt({ start }))).toEqual({
      ok: false,
      reason: "taken",
    });
  });

  it("moves a booking into a slot whose hold ran out, before the timer fires", async () => {
    const start = at(8);
    const held = await bookSlot(
      db!,
      attempt({
        start,
        staffId: bola,
        status: "held",
        holdExpiresAt: new Date(Date.now() - 60_000),
      }),
    );
    const moving = await bookSlot(
      db!,
      attempt({ start: at(12), staffId: bola }),
    );
    if (!held.ok || !moving.ok) throw new Error("couldn't book");
    // Booking clears lapsed holds too, so put this one back as it was.
    await db!
      .update(booking)
      .set({ status: "held" })
      .where(eq(booking.id, held.bookingId));

    expect(
      await rescheduleBooking(db!, {
        bookingId: moving.bookingId,
        businessId,
        start,
        actor: { type: "customer" },
      }),
    ).toEqual({ ok: true });

    const [old] = await db!
      .select({ status: booking.status })
      .from(booking)
      .where(eq(booking.id, held.bookingId));
    expect(old.status).toBe("expired");
  });

  it("hands a booking to a colleague whose hold ran out, before the timer fires", async () => {
    const start = at(5);
    const moving = await bookSlot(db!, attempt({ start }));
    const held = await bookSlot(
      db!,
      attempt({
        start,
        staffId: bola,
        status: "held",
        holdExpiresAt: new Date(Date.now() - 60_000),
      }),
    );
    if (!held.ok || !moving.ok) throw new Error("couldn't book");

    expect(
      await reassignBooking(db!, {
        bookingId: moving.bookingId,
        businessId,
        toStaffId: bola,
        actor: { type: "owner", id: "race-test" },
      }),
    ).toEqual({ ok: true });

    const [old] = await db!
      .select({ status: booking.status })
      .from(booking)
      .where(eq(booking.id, held.bookingId));
    expect(old.status).toBe("expired");
  });

  it("doesn't move a booking into a slot whose hold is still running", async () => {
    const start = at(3);
    const moving = await bookSlot(db!, attempt({ start }));
    const held = await bookSlot(
      db!,
      attempt({
        start,
        staffId: bola,
        status: "held",
        holdExpiresAt: new Date(Date.now() + 10 * 60_000),
      }),
    );
    const other = await bookSlot(db!, attempt({ start: at(1), staffId: bola }));
    if (!held.ok || !moving.ok || !other.ok) throw new Error("couldn't book");

    const taken = { ok: false, reason: "taken" };
    expect(
      await reassignBooking(db!, {
        bookingId: moving.bookingId,
        businessId,
        toStaffId: bola,
        actor: { type: "owner", id: "race-test" },
      }),
    ).toEqual(taken);
    expect(
      await rescheduleBooking(db!, {
        bookingId: other.bookingId,
        businessId,
        start,
        actor: { type: "customer" },
      }),
    ).toEqual(taken);
  });

  it("doesn't count cancelled bookings", async () => {
    const start = at(13);
    const first = await bookSlot(db!, attempt({ start }));
    expect(first.ok).toBe(true);
    await db!
      .update(booking)
      .set({ status: "cancelled" })
      .where(inArray(booking.id, [first.ok ? first.bookingId : ""]));
    expect((await bookSlot(db!, attempt({ start }))).ok).toBe(true);
  });

  it("lets the hold timer expire an unpaid hold, once", async () => {
    const held = await bookSlot(
      db!,
      attempt({
        start: at(20),
        status: "held",
        holdExpiresAt: new Date(Date.now() + 10 * 60_000),
      }),
    );
    if (!held.ok) throw new Error("couldn't hold");

    // Too early: the hold is still running.
    expect(await expireHoldIfStillHeld(db!, held.bookingId)).toBe(false);
    const later = new Date(Date.now() + 11 * 60_000);
    expect(await expireHoldIfStillHeld(db!, held.bookingId, later)).toBe(true);
    // A retry of the same timer step changes nothing.
    expect(await expireHoldIfStillHeld(db!, held.bookingId, later)).toBe(false);

    const [row] = await db!
      .select({ status: booking.status })
      .from(booking)
      .where(eq(booking.id, held.bookingId));
    expect(row.status).toBe("expired");
    const history = await db!
      .select({ type: bookingEvent.type })
      .from(bookingEvent)
      .where(eq(bookingEvent.bookingId, held.bookingId));
    expect(history.filter((e) => e.type === "expired")).toHaveLength(1);
  });

  it("leaves a booking alone if it was paid before the timer fired", async () => {
    const held = await bookSlot(
      db!,
      attempt({
        start: at(22),
        status: "held",
        holdExpiresAt: new Date(Date.now() + 10 * 60_000),
      }),
    );
    if (!held.ok) throw new Error("couldn't hold");
    await db!
      .update(booking)
      .set({ status: "confirmed", holdExpiresAt: null })
      .where(eq(booking.id, held.bookingId));

    const later = new Date(Date.now() + 11 * 60_000);
    expect(await expireHoldIfStillHeld(db!, held.bookingId, later)).toBe(false);
    const [row] = await db!
      .select({ status: booking.status })
      .from(booking)
      .where(eq(booking.id, held.bookingId));
    expect(row.status).toBe("confirmed");
  });

  it("keeps one customer record per email, whatever the capitals", async () => {
    await bookSlot(
      db!,
      attempt({
        start: at(17),
        customer: {
          name: "Kemi",
          email: "Kemi.Race@Example.com",
          phone: "0803 000 0000",
        },
      }),
    );
    await bookSlot(
      db!,
      attempt({
        start: at(17),
        staffId: bola,
        customer: {
          name: "Kemi A.",
          email: "kemi.race@example.com",
          phone: "0803 111 1111",
        },
      }),
    );
    const people = await db!
      .select({ name: customer.name, phone: customer.phone })
      .from(customer)
      .where(eq(customer.businessId, businessId));
    const kemi = people.filter((p) => p.name.startsWith("Kemi"));
    expect(kemi).toEqual([{ name: "Kemi A.", phone: "0803 111 1111" }]);
  });
});
