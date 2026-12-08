// Emails against a real Postgres (docs/plan.md M4): a confirmed booking gets
// a confirmation now and a reminder 24 hours before; cancelling stops the
// reminder and sends a cancellation. Gmail is a fake inbox; the Inngest
// functions run under Inngest's own test engine.
import { randomBytes, randomUUID } from "node:crypto";
import { InngestTestEngine } from "@inngest/test";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  bookSlot,
  cancelBooking,
  markBooking,
  rescheduleBooking,
  type BookSlotInput,
} from "@/server/booking";
import type { Database } from "@/server/db";
import * as schema from "@/server/db/schema";
import type { Email, Mailer } from "@/server/email/mailer";
import {
  notificationFunctions,
  REMINDER_BEFORE_MS,
} from "@/server/jobs/notifications";

const {
  availabilityRule,
  booking,
  bookingEvent,
  business,
  customer,
  invitation,
  organization,
  service,
  staff,
  staffInvitation,
  staffService,
  user,
} = schema;

const url = process.env.DATABASE_URL;
const pool = url ? new Pool({ connectionString: url, max: 10 }) : null;
const db = pool ? (drizzle(pool, { schema }) as Database) : null;

const businessId = randomUUID();
const ownerId = `owner-${randomUUID()}`;
let ada = "";
let svc: BookSlotInput["service"];

/** A fake Gmail that keeps what it's given. */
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

function engines(mailer: Mailer) {
  const [emails, rescheduled, reassigned, cancellation, invite] =
    notificationFunctions({
      db: db!,
      mailer,
    });
  return {
    emails: new InngestTestEngine({ function: emails }),
    rescheduled: new InngestTestEngine({ function: rescheduled }),
    reassigned: new InngestTestEngine({ function: reassigned }),
    cancellation: new InngestTestEngine({ function: cancellation }),
    invite: new InngestTestEngine({ function: invite }),
  };
}

const DAY = 24 * 60 * 60 * 1000;
let n = 0;
async function confirmedBooking(startsIn: number) {
  n += 1;
  const start = new Date(Date.now() + startsIn);
  start.setUTCSeconds(0, 0);
  const result = await bookSlot(db!, {
    businessId,
    staffId: ada,
    service: svc,
    start,
    customer: {
      name: `Kemi Ade${n}`,
      email: `kemi-${n}@example.com`,
      phone: "0803 123 4567",
    },
    status: "confirmed",
    manageTokenHash: randomUUID(),
    idempotencyKey: randomUUID(),
    source: { via: "notifications-test" },
  });
  if (!result.ok) throw new Error("couldn't book");
  return { bookingId: result.bookingId, start };
}

const confirmedEvent = (bookingId: string) =>
  [{ name: "booking/confirmed", data: { bookingId } }] as [
    { name: string; data: { bookingId: string } },
  ];

/** The test engine would really wait; skip the 24-hour sleep. */
const skipSleep = { id: "wait-for-reminder", handler: () => undefined };

const eventTypes = async (bookingId: string) =>
  (
    await db!
      .select({ type: bookingEvent.type })
      .from(bookingEvent)
      .where(eq(bookingEvent.bookingId, bookingId))
  ).map((e) => e.type);

describe.skipIf(!db)("booking emails against a real database", () => {
  beforeAll(async () => {
    await db!.insert(organization).values({
      id: businessId,
      name: "Gracey",
      slug: `gracey-${businessId.slice(0, 8)}`,
    });
    await db!.insert(business).values({
      id: businessId,
      phone: "0913 093 0145",
      address: "12 Allen Avenue, Ikeja",
    });
    await db!.insert(user).values({
      id: ownerId,
      name: "Grace Bello",
      email: `owner-${businessId}@example.com`,
    });
    const [a] = await db!
      .insert(staff)
      .values({ businessId, displayName: "Ada" })
      .returning({ id: staff.id });
    ada = a.id;
    const [s] = await db!
      .insert(service)
      .values({
        businessId,
        name: "Silk press",
        durationMin: 60,
        priceKobo: 3_500_000,
      })
      .returning();
    svc = s;
  });

  afterAll(async () => {
    if (!db) return;
    await db.delete(booking).where(eq(booking.businessId, businessId));
    await db.delete(customer).where(eq(customer.businessId, businessId));
    await db.delete(organization).where(eq(organization.id, businessId));
    await db.delete(user).where(inArray(user.id, [ownerId]));
    await pool!.end();
  });

  it("confirms now and reminds 24 hours before", async () => {
    const { bookingId, start } = await confirmedBooking(3 * DAY);
    const { sent, mailer } = inbox();
    const { emails } = engines(mailer);

    const { result, ctx } = await emails.execute({
      events: confirmedEvent(bookingId),
      steps: [skipSleep],
    });

    expect(result).toEqual({ confirmation: "sent", reminder: "sent" });
    expect(ctx.step.sleepUntil).toHaveBeenCalledWith(
      "wait-for-reminder",
      new Date(start.getTime() - REMINDER_BEFORE_MS),
    );
    expect(sent.map((e) => e.subject)).toEqual([
      expect.stringMatching(
        /^Booked: Silk press at Gracey, \w{3} \d+ \w{3}, \d{2}:\d{2}$/,
      ),
      expect.stringMatching(/^Reminder: Silk press at Gracey, /),
    ]);

    const [confirmation] = sent;
    expect(confirmation.to).toBe(`kemi-${n}@example.com`);
    expect(confirmation.fromName).toBe("Gracey");
    expect(confirmation.text).toMatch(/You're booked, Kemi\./i);
    expect(confirmation.text).toContain("12 Allen Avenue, Ikeja");
    expect(confirmation.html).toMatch(/\/gracey-[\w-]+\/booked\/[\w-]{40,}/);
    const ics = confirmation.attachments?.[0];
    expect(ics?.filename).toBe("booking.ics");
    expect(ics?.content).toContain(`UID:${bookingId}@openhour`);
    expect(ics?.content).toContain("METHOD:PUBLISH");

    expect(await eventTypes(bookingId)).toEqual(
      expect.arrayContaining(["confirmation_email", "reminder_email"]),
    );
  });

  it("skips the reminder when the booking is less than a day away", async () => {
    const { bookingId } = await confirmedBooking(3 * 60 * 60 * 1000);
    const { sent, mailer } = inbox();
    const { emails } = engines(mailer);

    const { result, ctx } = await emails.execute({
      events: confirmedEvent(bookingId),
    });
    expect(result).toEqual({ confirmation: "sent", reminder: "too soon" });
    expect(ctx.step.sleepUntil).not.toHaveBeenCalled();
    expect(sent).toHaveLength(1);
  });

  it("doesn't remind about a booking cancelled while waiting", async () => {
    const { bookingId, start } = await confirmedBooking(4 * DAY);
    const { sent, mailer } = inbox();
    const { emails } = engines(mailer);

    // The confirmation went out days ago; then the customer cancelled.
    expect(
      await cancelBooking(db!, {
        bookingId,
        businessId,
        actor: { type: "customer" },
      }),
    ).toEqual({ ok: true });
    const { result } = await emails.execute({
      events: confirmedEvent(bookingId),
      steps: [
        {
          id: "send-confirmation",
          handler: () => ({ startsAt: start.toISOString(), sent: true }),
        },
        skipSleep,
      ],
    });
    expect(result).toEqual({
      confirmation: "sent",
      reminder: "no longer needed",
    });
    expect(sent).toEqual([]);
  });

  it("doesn't send the old reminder for a booking that moved", async () => {
    const { bookingId, start } = await confirmedBooking(5 * DAY);
    const { sent, mailer } = inbox();
    const { emails } = engines(mailer);
    const moved = new Date(start.getTime() + 2 * 60 * 60 * 1000);
    await db!
      .update(booking)
      .set({
        startsAt: moved,
        endsAt: new Date(moved.getTime() + 60 * 60 * 1000),
        blocked: {
          start: moved,
          end: new Date(moved.getTime() + 60 * 60 * 1000),
        },
      })
      .where(eq(booking.id, bookingId));

    const { result } = await emails.execute({
      events: confirmedEvent(bookingId),
      steps: [
        {
          id: "send-confirmation",
          handler: () => ({ startsAt: start.toISOString(), sent: true }),
        },
        skipSleep,
      ],
    });
    expect(result).toEqual({
      confirmation: "sent",
      reminder: "no longer needed",
    });
    expect(sent).toEqual([]);
  });

  it("cancelling sends a cancellation that removes the calendar event", async () => {
    const { bookingId } = await confirmedBooking(6 * DAY);
    const { sent, mailer } = inbox();
    const { cancellation } = engines(mailer);

    await cancelBooking(db!, {
      bookingId,
      businessId,
      actor: { type: "owner", id: ownerId },
      reason: "Stylist is ill",
    });
    await cancellation.execute({
      events: [{ name: "booking/cancelled", data: { bookingId } }],
    });

    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toMatch(/^Cancelled: Silk press at Gracey, /);
    expect(sent[0].attachments?.[0].content).toContain("METHOD:CANCEL");
    expect(sent[0].attachments?.[0].content).toContain(
      `UID:${bookingId}@openhour`,
    );
    const [history] = await db!
      .select({ data: bookingEvent.data, actor: bookingEvent.actorType })
      .from(bookingEvent)
      .where(
        and(
          eq(bookingEvent.type, "cancelled"),
          eq(bookingEvent.bookingId, bookingId),
        ),
      );
    expect(history).toEqual({
      data: { reason: "Stylist is ill" },
      actor: "owner",
    });
  });

  it("sends nothing for a walk-in who gave no email", async () => {
    const start = new Date(Date.now() + 7 * DAY);
    start.setUTCSeconds(0, 0);
    const r = await bookSlot(db!, {
      businessId,
      staffId: ada,
      service: svc,
      start,
      customer: { name: "Bisi Ojo", email: null, phone: "0803 555 0101" },
      actor: { type: "owner", id: ownerId },
      status: "confirmed",
      manageTokenHash: randomUUID(),
      idempotencyKey: randomUUID(),
      source: { via: "dashboard", channel: "walk-in" },
    });
    if (!r.ok) throw new Error("couldn't book");
    const { sent, mailer } = inbox();
    const { emails, cancellation } = engines(mailer);

    await emails.execute({
      events: confirmedEvent(r.bookingId),
      steps: [skipSleep],
    });
    await cancelBooking(db!, {
      bookingId: r.bookingId,
      businessId,
      actor: { type: "owner", id: ownerId },
      reason: "Closed early",
    });
    await cancellation.execute({
      events: [{ name: "booking/cancelled", data: { bookingId: r.bookingId } }],
    });
    expect(sent).toHaveLength(0);
  });

  it("when the business cancels, says sorry and offers the nearest free times", async () => {
    // Ada works every day, 09:00 to 17:00, and does the service.
    await db!.insert(staffService).values({ staffId: ada, serviceId: svc.id });
    await db!.insert(availabilityRule).values(
      [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
        staffId: ada,
        weekday,
        startMin: 9 * 60,
        endMin: 17 * 60,
      })),
    );
    const { bookingId, start } = await confirmedBooking(12 * DAY);
    const { sent, mailer } = inbox();
    const { cancellation } = engines(mailer);

    await cancelBooking(db!, {
      bookingId,
      businessId,
      actor: { type: "owner", id: ownerId },
      reason: "Stylist is ill",
    });
    await cancellation.execute({
      events: [{ name: "booking/cancelled", data: { bookingId } }],
    });

    expect(sent).toHaveLength(1);
    const html = sent[0].html;
    expect(html).toContain("We&#x27;re sorry");
    expect(html).toContain("Stylist is ill");
    // Three one-tap links to book a nearby time with Ada.
    const links = [...html.matchAll(/href="([^"]*\/details\?[^"]*)"/g)].map(
      (m) => new URL(m[1].replaceAll("&amp;", "&")),
    );
    expect(links).toHaveLength(3);
    for (const l of links) {
      expect(l.pathname).toBe(
        `/gracey-${businessId.slice(0, 8)}/book/${svc.id}/details`,
      );
      expect(l.searchParams.get("staff")).toBe(ada);
      const at = new Date(l.searchParams.get("start")!).getTime();
      // Near the cancelled time, and not the cancelled time itself.
      expect(at).not.toBe(start.getTime());
      expect(Math.abs(at - start.getTime())).toBeLessThan(DAY);
    }
    expect(sent[0].text).toContain("See all times for Silk press");
    expect(sent[0].text).toContain("Their reason: “Stylist is ill”.");
  });

  it("when the customer cancels, there's no apology or offer", async () => {
    const { bookingId } = await confirmedBooking(13 * DAY);
    const { sent, mailer } = inbox();
    const { cancellation } = engines(mailer);
    await cancelBooking(db!, {
      bookingId,
      businessId,
      actor: { type: "customer", id: "someone" },
    });
    await cancellation.execute({
      events: [{ name: "booking/cancelled", data: { bookingId } }],
    });
    expect(sent).toHaveLength(1);
    expect(sent[0].html).toContain("Your booking is cancelled.");
    expect(sent[0].html).not.toContain("/details?");
  });

  it("won't cancel twice, or another business's booking", async () => {
    const { bookingId } = await confirmedBooking(7 * DAY);
    expect(
      await cancelBooking(db!, {
        bookingId,
        businessId: randomUUID(),
        actor: { type: "owner" },
      }),
    ).toEqual({ ok: false, reason: "That booking doesn't exist." });
    expect(
      (
        await cancelBooking(db!, {
          bookingId,
          businessId,
          actor: { type: "owner" },
        })
      ).ok,
    ).toBe(true);
    expect(
      await cancelBooking(db!, {
        bookingId,
        businessId,
        actor: { type: "owner" },
      }),
    ).toEqual({ ok: false, reason: "This booking was cancelled." });
  });

  it("emails a staff invite with a working link", async () => {
    const [person] = await db!
      .insert(staff)
      .values({ businessId, displayName: "Bola Ade" })
      .returning({ id: staff.id });
    const token = randomBytes(24).toString("base64url");
    await db!.insert(invitation).values({
      id: token,
      organizationId: businessId,
      email: "bola@example.com",
      role: "member",
      status: "pending",
      expiresAt: new Date(Date.now() + 7 * DAY),
      inviterId: ownerId,
    });
    await db!
      .insert(staffInvitation)
      .values({ invitationId: token, staffId: person.id });

    const { sent, mailer } = inbox();
    const { invite } = engines(mailer);
    const { result } = await invite.execute({
      events: [{ name: "team/invited", data: { staffId: person.id } }],
    });

    expect(result).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("bola@example.com");
    expect(sent[0].subject).toBe(
      "Grace Bello invited you to Gracey on OpenHour",
    );
    expect(sent[0].html).toContain(`/invite/${token}`);
    expect(sent[0].text).toContain("Hi Bola");
  });

  it("marks an appointment completed only once it has started", async () => {
    const { bookingId, start } = await confirmedBooking(2 * DAY);
    const mark = (now: Date, outcome: "complete" | "mark_no_show") =>
      markBooking(db!, {
        bookingId,
        businessId,
        outcome,
        actor: { type: "owner", id: ownerId },
        now,
      });

    expect(await mark(new Date(start.getTime() - 60_000), "complete")).toEqual({
      ok: false,
      reason: "You can mark this once the appointment has started.",
    });
    expect(await mark(new Date(start.getTime() + 60_000), "complete")).toEqual({
      ok: true,
    });
    // Once it's done, it can't become a no-show.
    expect(
      await mark(new Date(start.getTime() + 120_000), "mark_no_show"),
    ).toEqual({ ok: false, reason: "This booking has already happened." });
    expect(await eventTypes(bookingId)).toContain("completed");
  });

  it("lets staff mark only their own bookings", async () => {
    const { bookingId, start } = await confirmedBooking(8 * DAY);
    const later = new Date(start.getTime() + 60_000);
    const someoneElse = await markBooking(db!, {
      bookingId,
      businessId,
      outcome: "mark_no_show",
      actor: { type: "staff", id: "staff-user" },
      staffId: randomUUID(),
      now: later,
    });
    expect(someoneElse).toEqual({
      ok: false,
      reason: "That booking doesn't exist.",
    });
    const theirs = await markBooking(db!, {
      bookingId,
      businessId,
      outcome: "mark_no_show",
      actor: { type: "staff", id: "staff-user" },
      staffId: ada,
      now: later,
    });
    expect(theirs).toEqual({ ok: true });
    const [row] = await db!
      .select({ status: booking.status })
      .from(booking)
      .where(eq(booking.id, bookingId));
    expect(row.status).toBe("no_show");
  });

  it("moves a booking, emails the new time and reminds about that one", async () => {
    const { bookingId, start } = await confirmedBooking(5 * DAY);
    const to = new Date(start.getTime() + DAY);
    expect(
      await rescheduleBooking(db!, {
        bookingId,
        businessId,
        start: to,
        actor: { type: "customer" },
      }),
    ).toEqual({ ok: true });
    const [row] = await db!
      .select({ startsAt: booking.startsAt, endsAt: booking.endsAt })
      .from(booking)
      .where(eq(booking.id, bookingId));
    expect(row.startsAt.getTime()).toBe(to.getTime());
    expect(row.endsAt.getTime() - row.startsAt.getTime()).toBe(60 * 60_000);
    expect(await eventTypes(bookingId)).toContain("rescheduled");

    const { sent, mailer } = inbox();
    const { rescheduled } = engines(mailer);
    const { result, ctx } = await rescheduled.execute({
      events: [
        {
          name: "booking/rescheduled",
          data: { bookingId, startsAt: to.toISOString() },
        },
      ],
      steps: [skipSleep],
    });
    expect(result).toEqual({ reschedule: "sent", reminder: "sent" });
    expect(ctx.step.sleepUntil).toHaveBeenCalledWith(
      "wait-for-reminder",
      new Date(to.getTime() - REMINDER_BEFORE_MS),
    );
    expect(sent[0].subject).toMatch(/^Moved: Silk press at Gracey, /);
    expect(sent[0].text).toMatch(/Your new time, Kemi\./i);
    // Same calendar event, a newer version of it.
    const ics = sent[0].attachments![0].content;
    expect(ics).toContain(`UID:${bookingId}@openhour`);
    expect(Number(ics.match(/SEQUENCE:(\d+)/)![1])).toBeGreaterThan(0);

    // The first confirmation's reminder, for the old time, stands down.
    const old = engines(inbox().mailer).emails;
    const { result: stale } = await old.execute({
      events: confirmedEvent(bookingId),
      steps: [
        {
          id: "send-confirmation",
          handler: () => ({ startsAt: start.toISOString(), sent: true }),
        },
        skipSleep,
      ],
    });
    expect(stale).toEqual({
      confirmation: "sent",
      reminder: "no longer needed",
    });
  });

  it("won't move onto someone else's time, or move a cancelled booking", async () => {
    const first = await confirmedBooking(9 * DAY);
    const second = await confirmedBooking(9 * DAY + 3 * 60 * 60_000);
    expect(
      await rescheduleBooking(db!, {
        bookingId: first.bookingId,
        businessId,
        start: new Date(second.start.getTime() + 30 * 60_000),
        actor: { type: "customer" },
      }),
    ).toEqual({ ok: false, reason: "taken" });

    await cancelBooking(db!, {
      bookingId: first.bookingId,
      businessId,
      actor: { type: "customer" },
    });
    expect(
      (
        await rescheduleBooking(db!, {
          bookingId: first.bookingId,
          businessId,
          start: new Date(first.start.getTime() + DAY),
          actor: { type: "customer" },
        })
      ).ok,
    ).toBe(false);
  });
});
