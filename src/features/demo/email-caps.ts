import "server-only";
import { createHmac } from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { demoEmailDecision, type DemoEmailDecision } from "@/core/demo-caps";
import type { Database } from "@/server/db";
import { booking, bookingEvent, business, customer } from "@/server/db/schema";

const DAY_MS = 24 * 60 * 60_000;

/**
 * The visitor's IP address, hashed so it isn't stored as is. Null when the
 * request doesn't say (a local run, or a test).
 */
export async function visitorIpHash(): Promise<string | null> {
  const h = await headers();
  const ip =
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip")?.trim();
  if (!ip) return null;
  return createHmac("sha256", process.env.BETTER_AUTH_SECRET ?? "openhour")
    .update(`demo-ip:${ip}`)
    .digest("hex")
    .slice(0, 32);
}

/**
 * Whether a new demo booking may email its customer, counting the demo
 * bookings emailed in the last 24 hours.
 */
export async function demoEmailCheck(
  db: Database,
  input: { email: string | null; ipHash: string | null; now?: Date },
): Promise<DemoEmailDecision> {
  const email = input.email?.trim().toLowerCase();
  if (!email) return { send: false, reason: "email" };
  const since = new Date((input.now ?? new Date()).getTime() - DAY_MS);

  const [counts] = await db
    .select({
      total: sql<number>`count(*)::int`,
      email: sql<number>`count(*) filter (where lower(${customer.email}) = ${email})::int`,
      ip: input.ipHash
        ? sql<number>`count(*) filter (where ${bookingEvent.data}->>'ipHash' = ${input.ipHash})::int`
        : sql<number>`0`,
    })
    .from(booking)
    .innerJoin(
      business,
      and(eq(business.id, booking.businessId), eq(business.isDemo, true)),
    )
    .innerJoin(customer, eq(customer.id, booking.customerId))
    .leftJoin(
      bookingEvent,
      and(
        eq(bookingEvent.bookingId, booking.id),
        eq(bookingEvent.type, "created"),
      ),
    )
    .where(and(eq(booking.emailCustomer, true), gt(booking.createdAt, since)));

  return demoEmailDecision({
    total: Number(counts?.total ?? 0),
    email: Number(counts?.email ?? 0),
    ip: Number(counts?.ip ?? 0),
  });
}
