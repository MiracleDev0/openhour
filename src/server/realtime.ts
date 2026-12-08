import "server-only";
// Live updates through Pusher Channels (docs/plan.md §7.5). Events carry IDs
// and dates, never names or details: the dashboard and booking page refetch
// through the server, which checks permissions as usual, so a missed event
// only means a screen catches up a little later.
import { eq } from "drizzle-orm";
import Pusher from "pusher";
import { instantToWallClock, addDays } from "@/core/time";
import type { Database } from "./db";
import { booking, business } from "./db/schema";

/** Signed-in members of one business; /api/pusher/auth checks who joins. */
export const businessChannel = (businessId: string) =>
  `private-business-${businessId}`;
/** Public: only "these dates changed", for the booking page's times. */
export const availabilityChannel = (businessId: string) =>
  `availability-${businessId}`;

let client: Pusher | null | undefined;

/** The Pusher client, or null when it isn't set up (CI, tests, local without keys). */
export function pusher(): Pusher | null {
  if (client !== undefined) return client;
  const appId = process.env.PUSHER_APP_ID;
  const key = process.env.NEXT_PUBLIC_PUSHER_KEY;
  const secret = process.env.PUSHER_SECRET;
  const cluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER;
  client =
    appId && key && secret && cluster && !process.env.VITEST
      ? new Pusher({ appId, key, secret, cluster, useTLS: true })
      : null;
  return client;
}

export type BookingChange = "new" | "updated";

/** The business's dates a booking touches, usually one. */
function datesOf(startsAt: Date, endsAt: Date, zone: string): string[] {
  const first = instantToWallClock(startsAt, zone).date;
  // An end exactly at midnight doesn't touch the next day.
  const last = instantToWallClock(new Date(endsAt.getTime() - 1), zone).date;
  const dates = [first];
  while (dates.at(-1)! < last) dates.push(addDays(dates.at(-1)!, 1));
  return dates;
}

/**
 * Tells open dashboards and booking pages that a booking changed. Call it
 * after the transaction commits, so nobody refetches a change that then rolls
 * back. Never throws: the change is already saved.
 */
export async function announceBooking(
  db: Database,
  bookingId: string,
  change: BookingChange,
  /** Where it was before a move, so that day's times free up too. */
  was?: { startsAt: Date; endsAt: Date },
) {
  const p = pusher();
  if (!p) return;
  try {
    const [b] = await db
      .select({
        businessId: booking.businessId,
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
        timezone: business.timezone,
      })
      .from(booking)
      .innerJoin(business, eq(business.id, booking.businessId))
      .where(eq(booking.id, bookingId));
    if (!b) return;
    await p.triggerBatch([
      {
        channel: businessChannel(b.businessId),
        name: "booking",
        data: { bookingId, change },
      },
      {
        channel: availabilityChannel(b.businessId),
        name: "changed",
        data: {
          dates: [
            ...new Set([
              ...datesOf(b.startsAt, b.endsAt, b.timezone),
              ...(was ? datesOf(was.startsAt, was.endsAt, b.timezone) : []),
            ]),
          ],
        },
      },
    ]);
  } catch (error) {
    console.error("couldn't announce booking change", { bookingId, error });
  }
}
