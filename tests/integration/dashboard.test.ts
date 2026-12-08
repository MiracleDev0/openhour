// The dashboard's lists against a real Postgres: cancelled bookings keep
// their reason and who cancelled, search matches literally, and customers
// are counted by how their bookings went.
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  bookSlot,
  cancelBooking,
  markBooking,
  type BookSlotInput,
} from "@/server/booking";
import { db } from "@/server/db";
import {
  booking,
  bookingEvent,
  business,
  customer,
  organization,
  service,
  staff,
  user,
} from "@/server/db/schema";
import { listBookings, listCustomers } from "@/features/dashboard/queries";

const enabled = !!process.env.DATABASE_URL;
const businessId = randomUUID();
const ownerId = `owner-${randomUUID()}`;
let ada = "";
let svc: BookSlotInput["service"];

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
let n = 0;
async function book(name: string, startsIn: number, email?: string) {
  n += 1;
  const start = new Date(Date.now() + startsIn);
  start.setUTCSeconds(0, 0);
  const r = await bookSlot(db, {
    businessId,
    staffId: ada,
    service: svc,
    start,
    customer: {
      name,
      email: email ?? `${name.split(" ")[0].toLowerCase()}-${n}@example.com`,
      phone: "0803 123 4567",
    },
    status: "confirmed",
    manageTokenHash: randomUUID(),
    idempotencyKey: randomUUID(),
    source: { via: "dashboard-test" },
  });
  if (!r.ok) throw new Error("couldn't book");
  return { bookingId: r.bookingId, start };
}

describe.skipIf(!enabled)("dashboard lists against a real database", () => {
  beforeAll(async () => {
    await db.insert(organization).values({
      id: businessId,
      name: "Dashboard Test",
      slug: `dashboard-test-${businessId.slice(0, 8)}`,
    });
    await db.insert(business).values({ id: businessId });
    await db.insert(user).values({
      id: ownerId,
      name: "Grace Bello",
      email: `${ownerId}@example.com`,
    });
    const [a] = await db
      .insert(staff)
      .values({ businessId, displayName: "Ada" })
      .returning({ id: staff.id });
    ada = a.id;
    const [s] = await db
      .insert(service)
      .values({
        businessId,
        name: "Silk press",
        durationMin: 60,
        priceKobo: 2_500_000,
      })
      .returning();
    svc = s;
  });

  afterAll(async () => {
    await db.delete(booking).where(eq(booking.businessId, businessId));
    await db.delete(customer).where(eq(customer.businessId, businessId));
    await db.delete(organization).where(eq(organization.id, businessId));
    await db.delete(user).where(inArray(user.id, [ownerId]));
  });

  it("keeps cancelled bookings, with who cancelled and why", async () => {
    const { bookingId } = await book("Kemi Ade", 3 * DAY);
    await cancelBooking(db, {
      bookingId,
      businessId,
      actor: { type: "owner", id: ownerId },
      reason: "Stylist is ill",
    });
    const { bookingId: second } = await book("Bola Obi", 4 * DAY);
    await cancelBooking(db, {
      bookingId: second,
      businessId,
      actor: { type: "customer" },
    });

    const { rows } = await listBookings({ businessId, view: "cancelled" });
    const byId = new Map(rows.map((r) => [r.id, r.cancelled]));
    expect(byId.get(bookingId)).toEqual({
      reason: "Stylist is ill",
      by: "Grace Bello",
    });
    expect(byId.get(second)).toEqual({ reason: null, by: "customer" });

    const upcoming = await listBookings({ businessId, view: "upcoming" });
    expect(upcoming.rows.map((r) => r.id)).not.toContain(bookingId);
  });

  it("finds bookings by name only, matching literally", async () => {
    await book("Tunde Bakare", 5 * DAY, "tunde_100%@example.com");
    const byName = await listBookings({ businessId, view: "all", q: "tunde" });
    expect(byName.rows.map((r) => r.customerName)).toEqual(["Tunde Bakare"]);
    // Not by email.
    const byEmail = await listBookings({
      businessId,
      view: "all",
      q: "example.com",
    });
    expect(byEmail.rows).toHaveLength(0);
    // % and _ are just characters to search for, and no name has them.
    for (const q of ["%", "_"]) {
      const literal = await listBookings({ businessId, view: "all", q });
      expect(literal.rows).toHaveLength(0);
    }
  });

  it("pages through long lists", async () => {
    const all = await listBookings({ businessId, view: "all", limit: 2 });
    expect(all.rows).toHaveLength(2);
    expect(all.more).toBe(true);
    const rest = await listBookings({
      businessId,
      view: "all",
      limit: 2,
      offset: 2,
    });
    expect(rest.more).toBe(false);
  });

  it("counts each customer's visits, no-shows and cancellations", async () => {
    const email = `ngozi-${randomUUID()}@example.com`;
    const visit = await book("Ngozi Eze", 6 * DAY, email);
    const missed = await book("Ngozi Eze", 7 * DAY, email);
    const later = await book("Ngozi Eze", 8 * DAY, email);
    const after = (b: { start: Date }) => new Date(b.start.getTime() + HOUR);
    await markBooking(db, {
      bookingId: visit.bookingId,
      businessId,
      outcome: "complete",
      actor: { type: "owner", id: ownerId },
      now: after(visit),
    });
    await markBooking(db, {
      bookingId: missed.bookingId,
      businessId,
      outcome: "mark_no_show",
      actor: { type: "owner", id: ownerId },
      now: after(missed),
    });

    const { rows } = await listCustomers({ businessId, q: "ngozi" });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: "Ngozi Eze",
      completed: 1,
      noShows: 1,
      cancelled: 0,
      upcoming: 1,
    });
    expect(rows[0].lastBooked?.getTime()).toBe(later.start.getTime());
  });

  it("books a walk-in without an email, and knows them next time", async () => {
    const desk = async (startsIn: number, phone: string) => {
      const start = new Date(Date.now() + startsIn);
      start.setUTCSeconds(0, 0);
      const r = await bookSlot(db, {
        businessId,
        staffId: ada,
        service: { ...svc, depositKobo: 0 },
        start,
        customer: { name: "Bisi Ojo", email: null, phone },
        actor: { type: "owner", id: ownerId },
        status: "confirmed",
        manageTokenHash: randomUUID(),
        idempotencyKey: randomUUID(),
        source: { via: "dashboard", channel: "walk-in" },
      });
      if (!r.ok) throw new Error("couldn't book");
      return r.bookingId;
    };
    const first = await desk(20 * DAY, "0803 555 0101");
    // Same name, same number written differently: the same person.
    const again = await desk(21 * DAY, "08035550101");
    // Same name, another number: someone else.
    const other = await desk(22 * DAY, "0809 000 0000");

    const people = await db
      .select({ id: booking.customerId, email: customer.email })
      .from(booking)
      .innerJoin(customer, eq(customer.id, booking.customerId))
      .where(inArray(booking.id, [first, again, other]));
    const ids = new Set(people.map((p) => p.id));
    expect(ids.size).toBe(2);
    expect(people.every((p) => p.email === null)).toBe(true);

    const [created] = await db
      .select({
        actorType: bookingEvent.actorType,
        actorId: bookingEvent.actorId,
      })
      .from(bookingEvent)
      .where(eq(bookingEvent.bookingId, first));
    expect(created).toEqual({ actorType: "owner", actorId: ownerId });
  });
});
