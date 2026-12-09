// The team hears about bookings, against a real Postgres: the staff member
// it's with gets an email, the owner gets a copy, and each has a button that
// opens the booking in the dashboard.
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  bookSlot,
  cancelBooking,
  rescheduleBooking,
  type BookSlotInput,
} from "@/server/booking";
import { db } from "@/server/db";
import * as schema from "@/server/db/schema";
import type { Email, Mailer } from "@/server/email/mailer";
import { sendTeamBookingEmails } from "@/server/jobs/notifications";

const {
  booking,
  business,
  customer,
  member,
  organization,
  service,
  staff,
  user,
} = schema;

const businessId = randomUUID();
const ownerId = `owner-${randomUUID()}`;
const tundeId = `tunde-${randomUUID()}`;
let tunde = "";
let svc: BookSlotInput["service"];

function inbox() {
  const sent: Email[] = [];
  const mailer: Mailer = {
    async send(email) {
      sent.push(email);
      return { sent: true };
    },
  };
  return { sent, mailer };
}

let n = 0;
/** A booking with Tunde, each on its own day so they never clash. */
async function book(source: Record<string, unknown>) {
  n += 1;
  const start = new Date(Date.now() + (3 + n) * 86_400_000);
  start.setUTCHours(10, 0, 0, 0);
  const result = await bookSlot(db, {
    businessId,
    staffId: tunde,
    service: svc,
    start,
    customer: {
      name: "Kemi Ade",
      email: `kemi-${businessId}@example.com`,
      phone: "0803 123 4567",
    },
    status: "confirmed",
    manageTokenHash: randomUUID(),
    idempotencyKey: randomUUID(),
    source,
  });
  if (!result.ok) throw new Error("couldn't book");
  return result.bookingId;
}

describe.skipIf(!process.env.DATABASE_URL)("team booking emails", () => {
  beforeAll(async () => {
    await db.insert(organization).values({
      id: businessId,
      name: "Gracey",
      slug: `team-${businessId.slice(0, 8)}`,
    });
    await db.insert(business).values({ id: businessId });
    await db.insert(user).values([
      { id: ownerId, name: "Grace Bello", email: `${ownerId}@example.com` },
      { id: tundeId, name: "Tunde Bakare", email: `${tundeId}@example.com` },
    ]);
    await db.insert(member).values([
      {
        id: randomUUID(),
        organizationId: businessId,
        userId: ownerId,
        role: "owner",
      },
      {
        id: randomUUID(),
        organizationId: businessId,
        userId: tundeId,
        role: "member",
      },
    ]);
    const [t] = await db
      .insert(staff)
      .values({ businessId, displayName: "Tunde", userId: tundeId })
      .returning({ id: staff.id });
    tunde = t.id;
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
  });

  afterAll(async () => {
    await db.delete(booking).where(eq(booking.businessId, businessId));
    await db.delete(customer).where(eq(customer.businessId, businessId));
    await db.delete(organization).where(eq(organization.id, businessId));
    await db.delete(user).where(inArray(user.id, [ownerId, tundeId]));
  });

  it("emails the staff member and copies the owner, with a link to the booking", async () => {
    const bookingId = await book({ via: "booking-page" });
    const { sent, mailer } = inbox();
    expect(await sendTeamBookingEmails({ db, mailer }, bookingId)).toEqual({
      sent: 2,
    });

    const [toTunde, toOwner] = sent;
    expect(toTunde.to).toBe(`${tundeId}@example.com`);
    expect(toTunde.subject).toMatch(/^New booking: Kemi Ade, Haircut, /);
    expect(toTunde.html).toContain("New booking: Kemi Ade");
    expect(toTunde.text).toContain("0803 123 4567");
    expect(toTunde.text).toContain("Booked online");
    expect(toTunde.html).toMatch(
      new RegExp(
        `/dashboard\\?day=\\d{4}-\\d{2}-\\d{2}&amp;booking=${bookingId}`,
      ),
    );

    expect(toOwner.to).toBe(`${ownerId}@example.com`);
    expect(toOwner.subject).toMatch(/^New booking for Tunde: Kemi Ade, /);
    expect(toOwner.html).toContain("Tunde has a new booking");
  });

  it("doesn't email whoever added it at the desk", async () => {
    const bookingId = await book({ via: "dashboard", channel: "walk_in" });
    const { sent, mailer } = inbox();
    await sendTeamBookingEmails({ db, mailer }, bookingId, {
      byUserId: ownerId,
    });
    expect(sent.map((e) => e.to)).toEqual([`${tundeId}@example.com`]);
  });

  it("says when a booking was handed over", async () => {
    const bookingId = await book({ via: "booking-page" });
    const { sent, mailer } = inbox();
    await sendTeamBookingEmails({ db, mailer }, bookingId, {
      reassignedFrom: "Ada Okafor",
    });
    expect(sent[0].subject).toMatch(/^Handed over: Kemi Ade, /);
    expect(sent[0].text).toContain("It was with Ada Okafor");
  });

  it("tells the team when a customer cancels, with their reason", async () => {
    const bookingId = await book({ via: "booking-page" });
    await cancelBooking(db, {
      bookingId,
      businessId,
      actor: { type: "customer" },
      reason: "Running late",
    });
    const { sent, mailer } = inbox();
    await sendTeamBookingEmails({ db, mailer }, bookingId, {
      kind: "cancelled",
    });
    expect(sent.map((e) => e.subject)).toEqual([
      expect.stringMatching(/^Cancelled: Kemi Ade, Haircut, /),
      expect.stringMatching(/^Cancelled for Tunde: Kemi Ade, /),
    ]);
    expect(sent[0].html).toContain("Your booking with Kemi Ade is cancelled");
    expect(sent[0].text).toContain("Cancelled by the customer: Running late.");
    expect(sent[1].html).toContain("Tunde&#x27;s booking with Kemi Ade");
  });

  it("tells the team when a booking moves, with the old time", async () => {
    const bookingId = await book({ via: "booking-page" });
    const [row] = await db
      .select({ startsAt: booking.startsAt })
      .from(booking)
      .where(eq(booking.id, bookingId));
    const to = new Date(row.startsAt.getTime() + 2 * 60 * 60 * 1000);
    expect(
      (
        await rescheduleBooking(db, {
          bookingId,
          businessId,
          start: to,
          actor: { type: "customer" },
        })
      ).ok,
    ).toBe(true);
    const { sent, mailer } = inbox();
    await sendTeamBookingEmails({ db, mailer }, bookingId, {
      kind: "moved",
      movedFrom: row.startsAt.toISOString(),
      startsAt: to.toISOString(),
    });
    expect(sent[0].subject).toMatch(/^Moved: Kemi Ade, /);
    expect(sent[0].text).toContain("It was ");

    // Moved again since: this one has nothing to say.
    const stale = inbox();
    expect(
      await sendTeamBookingEmails({ db, mailer: stale.mailer }, bookingId, {
        kind: "moved",
        startsAt: row.startsAt.toISOString(),
      }),
    ).toBeNull();
  });

  it("leaves the owner out when their copies are off", async () => {
    await db
      .update(business)
      .set({ ownerEmailCopies: false })
      .where(eq(business.id, businessId));
    const bookingId = await book({ via: "booking-page" });
    const { sent, mailer } = inbox();
    await sendTeamBookingEmails({ db, mailer }, bookingId);
    expect(sent.map((e) => e.to)).toEqual([`${tundeId}@example.com`]);
  });
});
