// Suspending someone, against a real Postgres: their bookings in the period
// move to a free colleague at the same time where possible, the rest are
// cancelled, and customers can't book them while suspended.
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, todayIn, wallClockToInstant } from "@/core/time";
import {
  getAvailability,
  getBookableService,
  getBookingBusiness,
} from "@/features/booking/queries";
import { applyCover, planCover } from "@/features/team/cover";
import { bookSlot, type BookSlotInput } from "@/server/booking";
import { db } from "@/server/db";
import * as schema from "@/server/db/schema";
import type { Email, Mailer } from "@/server/email/mailer";
import { sendBookingEmail } from "@/server/jobs/notifications";

const {
  availabilityRule,
  booking,
  bookingEvent,
  business,
  customer,
  organization,
  service,
  staff,
  staffService,
} = schema;

const businessId = randomUUID();
const slug = `suspend-${businessId.slice(0, 8)}`;
const zone = "Africa/Lagos";
let tunde = "";
let ada = "";
let svc: BookSlotInput["service"];
/** Three days ahead, so every time is in the future whenever this runs. */
const day = addDays(todayIn(zone), 3);
const at = (minutes: number) => wallClockToInstant(day, minutes, zone);

async function book(staffId: string, minutes: number, who: string) {
  const result = await bookSlot(db, {
    businessId,
    staffId,
    service: svc,
    start: at(minutes),
    customer: {
      name: who,
      email: `${who.toLowerCase()}-${businessId}@example.com`,
      phone: "0803 123 4567",
    },
    status: "confirmed",
    manageTokenHash: randomUUID(),
    idempotencyKey: randomUUID(),
    source: { via: "suspend-test" },
  });
  if (!result.ok) throw new Error("couldn't book");
  return result.bookingId;
}

async function suspend(staffId: string, from: Date, until: Date | null) {
  await db
    .update(staff)
    .set({ suspendedFrom: from, suspendedUntil: until })
    .where(eq(staff.id, staffId));
}

describe.skipIf(!process.env.DATABASE_URL)("suspending staff", () => {
  beforeAll(async () => {
    await db
      .insert(organization)
      .values({ id: businessId, name: "Gracey", slug });
    await db.insert(business).values({ id: businessId, timezone: zone });
    const rows = await db
      .insert(staff)
      .values([
        { businessId, displayName: "Tunde Bakare", position: 0 },
        { businessId, displayName: "Ada Okafor", position: 1 },
      ])
      .returning({ id: staff.id });
    [tunde, ada] = rows.map((r) => r.id);
    const [s] = await db
      .insert(service)
      .values({
        businessId,
        name: "Haircut",
        durationMin: 60,
        priceKobo: 500_000,
      })
      .returning();
    svc = s;
    await db.insert(staffService).values([
      { staffId: tunde, serviceId: s.id },
      { staffId: ada, serviceId: s.id },
    ]);
    // Both work 09:00–18:00 every day.
    await db.insert(availabilityRule).values(
      [tunde, ada].flatMap((staffId) =>
        [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
          staffId,
          weekday,
          startMin: 9 * 60,
          endMin: 18 * 60,
        })),
      ),
    );
  });

  afterAll(async () => {
    await db.delete(booking).where(eq(booking.businessId, businessId));
    await db.delete(customer).where(eq(customer.businessId, businessId));
    await db.delete(organization).where(eq(organization.id, businessId));
  });

  it("moves what it can to a free colleague and cancels the rest", async () => {
    const moves = await book(tunde, 10 * 60, "Kemi");
    const clash = await book(tunde, 14 * 60, "Bisi");
    // Ada is busy at 14:00, so Bisi's booking has nowhere to go.
    await book(ada, 14 * 60, "Ngozi");

    const from = wallClockToInstant(day, 0, zone);
    const until = wallClockToInstant(addDays(day, 1), 0, zone);

    const plan = await planCover({ slug, staffId: tunde, from, until });
    expect(plan.map((p) => [p.customerName, p.to?.name ?? null])).toEqual([
      ["Kemi", "Ada Okafor"],
      ["Bisi", null],
    ]);

    await suspend(tunde, from, until);
    const done = await applyCover({
      slug,
      businessId,
      staffId: tunde,
      from,
      until,
      actor: { type: "owner", id: "owner-1" },
      reason: "Tunde Bakare isn't available then",
    });
    expect(done).toEqual({ moved: 1, cancelled: 1 });

    const rows = await db
      .select({
        id: booking.id,
        staffId: booking.staffId,
        status: booking.status,
      })
      .from(booking)
      .where(inArray(booking.id, [moves, clash]));
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get(moves)).toMatchObject({
      staffId: ada,
      status: "confirmed",
    });
    expect(byId.get(clash)).toMatchObject({
      staffId: tunde,
      status: "cancelled",
    });

    const events = await db
      .select({ type: bookingEvent.type, data: bookingEvent.data })
      .from(bookingEvent)
      .where(eq(bookingEvent.bookingId, moves));
    expect(events.find((e) => e.type === "reassigned")?.data).toEqual({
      from: "Tunde Bakare",
      to: "Ada Okafor",
    });

    // The customer who moved hears who they'll see now.
    const sent: Email[] = [];
    const mailer: Mailer = {
      async send(email) {
        sent.push(email);
        return { sent: true };
      },
    };
    await sendBookingEmail({ db, mailer }, moves, "reassign", {
      fromStaffName: "Tunde Bakare",
    });
    expect(sent[0].subject).toMatch(/^Updated: Haircut at Gracey, /);
    expect(sent[0].html).toContain("Same time, now with Ada Okafor.");
    expect(sent[0].text).toContain("Tunde Bakare isn't available then");

    // The one that couldn't move gets the apology with the reason.
    await sendBookingEmail({ db, mailer }, clash, "cancellation");
    expect(sent[1].text).toContain("Tunde Bakare isn't available then");
  });

  it("keeps customers from booking someone while they're suspended", async () => {
    const biz = (await getBookingBusiness(slug))!;
    const bookable = (await getBookableService(businessId, svc.id))!;
    // Suspended that day only: still on the team, but no times that day.
    expect(bookable.team.map((s) => s.id)).toContain(tunde);
    const [that] = await getAvailability({
      biz,
      svc: bookable,
      staffId: tunde,
      from: day,
      days: 1,
    });
    expect(that.slots).toEqual([]);
    const [next] = await getAvailability({
      biz,
      svc: bookable,
      staffId: tunde,
      from: addDays(day, 1),
      days: 1,
    });
    expect(next.slots.length).toBeGreaterThan(0);

    // Suspended from now until lifted: off the team altogether.
    await suspend(tunde, new Date(Date.now() - 60_000), null);
    const after = (await getBookableService(businessId, svc.id))!;
    expect(after.team.map((s) => s.id)).toEqual([ada]);
  });
});
