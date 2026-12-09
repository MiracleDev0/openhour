import "server-only";
// Builds the demo businesses from scratch: wipes the old ones and everything
// visitors did to them, then writes them again with a fresh calendar around
// today. Run nightly by Inngest, and by hand with `pnpm demo:reset`.
import { createHash, createHmac, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { eq, inArray, like, sql } from "drizzle-orm";
import {
  instantToWallClock,
  parseTime,
  todayIn,
  wallClockToInstant,
  wholeDaysToPeriod,
} from "@/core/time";
import type { Database } from "@/server/db";
import {
  availabilityRule,
  booking,
  bookingEvent,
  business,
  customer,
  member,
  organization,
  payment,
  service,
  staff,
  staffService,
  timeOff,
  user,
  account,
} from "@/server/db/schema";
import { DEMO_BUSINESSES, SURNAMES, type DemoBusiness } from "./data";
import {
  daysOffFor,
  peopleOf,
  planDemoBookings,
  type PlannedBooking,
} from "./schedule";

const ZONE = "Africa/Lagos";
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Demo accounts' ids all start with this, so a reset can find them. */
export const DEMO_USER_PREFIX = "demo-";

export const demoUserId = (slug: string, role: "owner" | "manager") =>
  `${DEMO_USER_PREFIX}${slug}-${role}`;

export const demoEmail = (slug: string, role: "owner" | "manager") =>
  `${role}.${slug}@example.com`;

/**
 * The demo accounts' password: derived from the auth secret, so it's never
 * written down and differs between environments. Only the server signs in
 * with it, from the landing page's button.
 */
export function demoPassword(): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  return createHmac("sha256", secret)
    .update("openhour-demo-accounts")
    .digest("hex")
    .slice(0, 32);
}

const kobo = (naira: number) => naira * 100;

function phoneFor(key: string) {
  // Eight hex digits fit a safe integer; the whole hash would print as 1e+76.
  const hex = createHash("sha256").update(key).digest("hex").slice(0, 8);
  const digits = String(parseInt(hex, 16) % 100_000_000).padStart(8, "0");
  return `080${digits.slice(0, 1)} ${digits.slice(1, 4)} ${digits.slice(4, 8)}`;
}

/** A planned booking's customer; some walk-ins give no email. */
function customerOf(biz: DemoBusiness, b: PlannedBooking) {
  const first = biz.customers[b.customer.first];
  const surname =
    SURNAMES[(b.customer.first * 5 + b.customer.surname) % SURNAMES.length];
  const name = `${first} ${surname}`;
  const email =
    b.channel === "walk_in" && b.customer.surname === 0
      ? null
      : `${first}.${surname}@example.com`.toLowerCase();
  return { name, email, key: email ?? `walk-in:${name}` };
}

/** Removes every demo business and account, with all their data. */
async function wipe(tx: Database) {
  const ids = (
    await tx
      .select({ id: business.id })
      .from(business)
      .where(eq(business.isDemo, true))
  ).map((r) => r.id);
  if (ids.length) {
    const bookings = tx
      .select({ id: booking.id })
      .from(booking)
      .where(inArray(booking.businessId, ids));
    await tx.delete(payment).where(inArray(payment.bookingId, bookings));
    await tx.delete(booking).where(inArray(booking.businessId, ids));
    await tx.delete(customer).where(inArray(customer.businessId, ids));
    // Cascades to the business, staff, services, hours, members and invites.
    await tx.delete(organization).where(inArray(organization.id, ids));
  }
  await tx.delete(user).where(like(user.id, `${DEMO_USER_PREFIX}%`));
}

async function seedOne(
  tx: Database,
  biz: DemoBusiness,
  now: Date,
  passwordHash: string,
) {
  const today = todayIn(ZONE, now);
  const nowMin = instantToWallClock(now, ZONE).minutes;
  const id = randomUUID();

  await tx.insert(organization).values({ id, name: biz.name, slug: biz.slug });
  await tx.insert(business).values({
    id,
    timezone: ZONE,
    about: biz.about,
    address: biz.address,
    phone: biz.phone,
    slotIntervalMin: biz.slotIntervalMin,
    minNoticeMin: biz.minNoticeMin,
    maxAdvanceDays: 60,
    cancelWindowHours: biz.cancelWindowHours,
    // The demo team's addresses aren't real.
    ownerEmailCopies: false,
    isDemo: true,
  });

  // The owner and the manager sign in; the rest of the team doesn't.
  const accounts = (["owner", "manager"] as const).map((role) => ({
    role,
    id: demoUserId(biz.slug, role),
    name: role === "owner" ? biz.owner.name : biz.manager.name,
  }));
  await tx.insert(user).values(
    accounts.map((a) => ({
      id: a.id,
      name: a.name,
      email: demoEmail(biz.slug, a.role),
      emailVerified: true,
    })),
  );
  await tx.insert(account).values(
    accounts.map((a) => ({
      id: randomUUID(),
      accountId: a.id,
      providerId: "credential",
      userId: a.id,
      password: passwordHash,
    })),
  );
  await tx.insert(member).values(
    accounts.map((a) => ({
      id: randomUUID(),
      organizationId: id,
      userId: a.id,
      role: a.role === "owner" ? "owner" : "admin",
    })),
  );

  const services = await tx
    .insert(service)
    .values(
      biz.services.map((s, position) => ({
        businessId: id,
        name: s.name,
        description: s.description,
        durationMin: s.durationMin,
        priceKobo: kobo(s.price),
        depositKobo: kobo(s.deposit ?? 0),
        bufferAfterMin: s.bufferAfterMin ?? 0,
        position,
      })),
    )
    .returning({ id: service.id });

  const people = peopleOf(biz);
  const team = await tx
    .insert(staff)
    .values(
      people.map((p, position) => ({
        businessId: id,
        displayName: p.name,
        userId: position < 2 ? accounts[position].id : null,
        position,
      })),
    )
    .returning({ id: staff.id });

  await tx.insert(staffService).values(
    people.flatMap((p, i) =>
      biz.services
        .map((s, j) => ({ s, j }))
        .filter(({ s }) => !p.services || p.services.includes(s.name))
        .map(({ j }) => ({ staffId: team[i].id, serviceId: services[j].id })),
    ),
  );
  await tx.insert(availabilityRule).values(
    people.flatMap((p, i) =>
      p.hours.map(([weekday, from, to]) => ({
        staffId: team[i].id,
        weekday,
        startMin: parseTime(from)!,
        endMin: parseTime(to)!,
      })),
    ),
  );
  const off = daysOffFor(today);
  await tx.insert(timeOff).values({
    staffId: team[off[0].person].id,
    period: wholeDaysToPeriod(off[0].date, off.at(-1)!.date, ZONE),
    reason: "Family wedding",
    addedByRole: "owner",
  });

  // Customers: one per email; walk-ins without one are kept by name.
  const plan = planDemoBookings(biz, { today, nowMin });
  const unique = new Map(
    plan.map((b) => {
      const c = customerOf(biz, b);
      return [c.key, c];
    }),
  );
  const rows = await tx
    .insert(customer)
    .values(
      [...unique.entries()].map(([key, p]) => ({
        businessId: id,
        name: p.name,
        email: p.email,
        phone: phoneFor(`${biz.slug}:${key}`),
      })),
    )
    .returning({ id: customer.id, email: customer.email, name: customer.name });
  const customers = new Map(
    rows.map((r) => [r.email ?? `walk-in:${r.name}`, r.id]),
  );

  const owner = accounts[0];
  const manager = accounts[1];
  const bookingRows: (typeof booking.$inferInsert)[] = [];
  const eventRows: (typeof bookingEvent.$inferInsert)[] = [];
  const paymentRows: (typeof payment.$inferInsert)[] = [];
  for (const b of plan) {
    const s = biz.services[b.service];
    const { name, key } = customerOf(biz, b);
    const startsAt = wallClockToInstant(b.date, b.startMin, ZONE);
    const endsAt = wallClockToInstant(b.date, b.endMin, ZONE);
    const online = b.channel === "online";
    const deposit = online ? kobo(s.deposit ?? 0) : 0;
    const createdAt = new Date(
      Math.min(
        now.getTime() - MINUTE,
        startsAt.getTime() -
          (b.bookedDaysBefore ? b.bookedDaysBefore * DAY : 20 * MINUTE),
      ),
    );
    const bookingId = randomUUID();
    bookingRows.push({
      id: bookingId,
      businessId: id,
      staffId: team[b.person].id,
      serviceId: services[b.service].id,
      customerId: customers.get(key)!,
      customerName: name,
      startsAt,
      endsAt,
      blocked: {
        start: startsAt,
        end: new Date(endsAt.getTime() + (s.bufferAfterMin ?? 0) * MINUTE),
      },
      status: b.status,
      priceKobo: kobo(s.price),
      depositKobo: deposit,
      // Sample customers aren't real people.
      emailCustomer: false,
      manageTokenHash: createHash("sha256").update(randomUUID()).digest("hex"),
      idempotencyKey: randomUUID(),
      createdAt,
    });
    const deskBy = b.person % 2 === 0 ? owner : manager;
    eventRows.push({
      bookingId,
      type: "created",
      toStatus: "confirmed",
      actorType: online ? "customer" : deskBy.role,
      actorId: online ? null : deskBy.id,
      data: online
        ? { via: "booking-page" }
        : { via: "dashboard", channel: b.channel },
      at: createdAt,
    });
    if (deposit)
      paymentRows.push({
        bookingId,
        reference: `demo-${bookingId}`,
        amountKobo: deposit,
        status: b.status === "cancelled" ? "refunded" : "success",
        paidAt: createdAt,
      });
    const after = new Date(Math.min(endsAt.getTime(), now.getTime() - MINUTE));
    if (b.status === "completed" || b.status === "no_show")
      eventRows.push({
        bookingId,
        type: b.status,
        fromStatus: "confirmed",
        toStatus: b.status,
        actorType: deskBy.role,
        actorId: deskBy.id,
        at: after,
      });
    if (b.status === "cancelled")
      eventRows.push({
        bookingId,
        type: "cancelled",
        fromStatus: "confirmed",
        toStatus: "cancelled",
        actorType: "customer",
        data: { reason: "Something came up" },
        at: new Date(
          Math.min(startsAt.getTime() - DAY, now.getTime() - MINUTE),
        ),
      });
  }
  for (let i = 0; i < bookingRows.length; i += 500)
    await tx.insert(booking).values(bookingRows.slice(i, i + 500));
  for (let i = 0; i < eventRows.length; i += 500)
    await tx.insert(bookingEvent).values(eventRows.slice(i, i + 500));
  for (let i = 0; i < paymentRows.length; i += 500)
    await tx.insert(payment).values(paymentRows.slice(i, i + 500));
  return { slug: biz.slug, bookings: bookingRows.length };
}

/**
 * Wipes and rebuilds every demo business, in one transaction. With
 * `onlyIfMissing`, leaves them alone if they're already there (for tests).
 */
export async function resetDemo(
  db: Database,
  now = new Date(),
  opts: { onlyIfMissing?: boolean } = {},
) {
  const passwordHash = await hashPassword(demoPassword());
  return db.transaction(async (tx) => {
    // One reset at a time: the nightly run, a manual one, or a test's.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext('openhour-demo-reset'))`,
    );
    if (opts.onlyIfMissing) {
      const [existing] = await tx
        .select({ id: business.id })
        .from(business)
        .where(eq(business.isDemo, true))
        .limit(1);
      if (existing) return [];
    }
    await wipe(tx as unknown as Database);
    const made = [];
    for (const biz of DEMO_BUSINESSES)
      made.push(
        await seedOne(tx as unknown as Database, biz, now, passwordHash),
      );
    return made;
  });
}
