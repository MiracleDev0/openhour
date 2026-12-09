// The demo against a real Postgres: the nightly reset builds the sample
// businesses, and visitors' bookings email them only within the day's caps.
// One file, run in order: the reset wipes every demo business, including the
// one the cap tests make.
import { randomUUID } from "node:crypto";
import { and, eq, inArray, like } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { DEMO_BUSINESSES } from "@/features/demo/data";
import { demoEmailCheck } from "@/features/demo/email-caps";
import { resetDemo } from "@/features/demo/seed";
import { bookSlot, type BookSlotInput } from "@/server/booking";
import { db } from "@/server/db";
import * as schema from "@/server/db/schema";
import type { Email, Mailer } from "@/server/email/mailer";
import {
  sendBookingEmail,
  sendTeamBookingEmails,
} from "@/server/jobs/notifications";

const { booking, business, customer, member, organization, service, staff } =
  schema;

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

describe.skipIf(!process.env.DATABASE_URL)("demo", () => {
  const businessId = randomUUID();
  let staffId = "";
  let svc: BookSlotInput["service"];
  let slot = 0;

  /** A booking at the next free hour, a few days out. */
  async function book(
    email: string,
    opts: { ipHash?: string; emailCustomer?: boolean } = {},
  ) {
    const start = new Date(Date.now() + 3 * 86_400_000);
    start.setUTCHours(0, 0, 0, 0);
    start.setTime(start.getTime() + slot++ * 3_600_000);
    const result = await bookSlot(db, {
      businessId,
      staffId,
      service: svc,
      start,
      customer: { name: "Visitor", email, phone: "0803 123 4567" },
      status: "confirmed",
      manageTokenHash: randomUUID(),
      idempotencyKey: randomUUID(),
      source: {
        via: "booking-page",
        ...(opts.ipHash && { ipHash: opts.ipHash }),
      },
      emailCustomer: opts.emailCustomer ?? true,
    });
    if (!result.ok) throw new Error("couldn't book");
    return result.bookingId;
  }

  afterAll(async () => {
    await db.delete(booking).where(eq(booking.businessId, businessId));
    await db.delete(customer).where(eq(customer.businessId, businessId));
    await db.delete(organization).where(eq(organization.id, businessId));
  });

  it("builds the four sample businesses, the same each time", async () => {
    const first = await resetDemo(db);
    const again = await resetDemo(db);
    expect(again.map((b) => b.slug)).toEqual(
      DEMO_BUSINESSES.map((b) => b.slug),
    );
    expect(again.map((b) => b.bookings)).toEqual(first.map((b) => b.bookings));

    const orgs = await db
      .select({ id: organization.id, slug: organization.slug })
      .from(organization)
      .innerJoin(business, eq(business.id, organization.id))
      .where(eq(business.isDemo, true));
    expect(orgs.map((o) => o.slug).sort()).toEqual(
      DEMO_BUSINESSES.map((b) => b.slug).sort(),
    );

    for (const org of orgs) {
      const team = await db
        .select({ id: staff.id })
        .from(staff)
        .where(eq(staff.businessId, org.id));
      // The owner, one manager and at least three staff.
      expect(team.length).toBeGreaterThanOrEqual(5);
      const roles = await db
        .select({ role: member.role })
        .from(member)
        .where(eq(member.organizationId, org.id));
      expect(roles.map((r) => r.role).sort()).toEqual(["admin", "owner"]);
    }

    // The sample bookings never email anyone.
    const emailed = await db
      .select({ id: booking.id })
      .from(booking)
      .where(
        and(
          inArray(
            booking.businessId,
            orgs.map((o) => o.id),
          ),
          eq(booking.emailCustomer, true),
        ),
      );
    expect(emailed).toEqual([]);

    // Sample accounts only, on example.com.
    const users = await db
      .select({ email: schema.user.email })
      .from(schema.user)
      .where(like(schema.user.id, "demo-%"));
    expect(users.length).toBe(DEMO_BUSINESSES.length * 2);
    expect(users.every((u) => u.email.endsWith("@example.com"))).toBe(true);
  });

  it("caps the emails per address and per visitor", async () => {
    await db.insert(organization).values({
      id: businessId,
      name: "Demo test",
      slug: `demo-test-${businessId.slice(0, 8)}`,
    });
    await db.insert(business).values({ id: businessId, isDemo: true });
    const [s] = await db
      .insert(staff)
      .values({ businessId, displayName: "Tunde" })
      .returning({ id: staff.id });
    staffId = s.id;
    const [v] = await db
      .insert(service)
      .values({ businessId, name: "Haircut", durationMin: 30, priceKobo: 0 })
      .returning();
    svc = v;

    const tag = randomUUID().slice(0, 8);
    const email = `cap-${tag}@example.com`;
    for (let i = 0; i < 4; i++) await book(email);
    expect(await demoEmailCheck(db, { email, ipHash: null })).toEqual({
      send: true,
    });
    // Bookings that weren't emailed don't count.
    await book(email, { emailCustomer: false });
    expect((await demoEmailCheck(db, { email, ipHash: null })).send).toBe(true);
    await book(email.toUpperCase());
    expect(await demoEmailCheck(db, { email, ipHash: null })).toEqual({
      send: false,
      reason: "email",
    });

    const ipHash = `ip-${tag}`;
    for (let i = 0; i < 7; i++)
      await book(`visitor-${tag}-${i}@example.com`, { ipHash });
    expect(
      await demoEmailCheck(db, { email: `new-${tag}@example.com`, ipHash }),
    ).toEqual({ send: false, reason: "ip" });
    expect(
      (
        await demoEmailCheck(db, {
          email: `new-${tag}@example.com`,
          ipHash: `other-${tag}`,
        })
      ).send,
    ).toBe(true);
  });

  it("labels demo emails and skips the ones it shouldn't send", async () => {
    const { sent, mailer } = inbox();
    const deps = { db, mailer };
    const tag = randomUUID().slice(0, 8);

    const emailed = await book(`label-${tag}@example.com`);
    expect(await sendBookingEmail(deps, emailed, "confirmation")).toMatchObject(
      { sent: true },
    );
    expect(sent[0].subject).toMatch(/^Demo: Booked: Haircut at Demo test/);
    expect(sent[0].html).toContain("This is from the OpenHour demo");

    // No reminders in the demo, and no emails past the cap.
    expect(await sendBookingEmail(deps, emailed, "reminder")).toBeNull();
    const capped = await book(`label-${tag}@example.com`, {
      emailCustomer: false,
    });
    expect(await sendBookingEmail(deps, capped, "confirmation")).toBeNull();

    // The sample team have no real inboxes.
    expect(await sendTeamBookingEmails(deps, emailed)).toEqual({ sent: 0 });
    expect(sent).toHaveLength(1);
  });
});
