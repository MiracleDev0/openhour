// Two people booking with the same email (a parent for two children, or one
// person testing) share a customer record, but each booking keeps the name
// it was made under: a new booking never renames an earlier one.
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bookSlot, type BookSlotInput } from "@/server/booking";
import { db } from "@/server/db";
import * as schema from "@/server/db/schema";

const { booking, business, customer, organization, service, staff } = schema;

const businessId = randomUUID();
let staffId = "";
let svc: BookSlotInput["service"];

async function book(name: string, daysAhead: number) {
  const start = new Date(Date.now() + daysAhead * 86_400_000);
  start.setUTCHours(10, 0, 0, 0);
  const result = await bookSlot(db, {
    businessId,
    staffId,
    service: svc,
    start,
    customer: { name, email: "family@example.com", phone: "0803 123 4567" },
    status: "confirmed",
    manageTokenHash: randomUUID(),
    idempotencyKey: randomUUID(),
    source: { via: "booking-page" },
  });
  if (!result.ok) throw new Error("couldn't book");
  return result.bookingId;
}

describe.skipIf(!process.env.DATABASE_URL)("customer names", () => {
  beforeAll(async () => {
    await db
      .insert(organization)
      .values({
        id: businessId,
        name: "Gracey",
        slug: `names-${businessId.slice(0, 8)}`,
      });
    await db.insert(business).values({ id: businessId });
    const [s] = await db
      .insert(staff)
      .values({ businessId, displayName: "Tunde" })
      .returning({ id: staff.id });
    staffId = s.id;
    const [v] = await db
      .insert(service)
      .values({
        businessId,
        name: "Haircut",
        durationMin: 60,
        priceKobo: 500_000,
      })
      .returning();
    svc = v;
  });

  afterAll(async () => {
    await db.delete(booking).where(eq(booking.businessId, businessId));
    await db.delete(customer).where(eq(customer.businessId, businessId));
    await db.delete(organization).where(eq(organization.id, businessId));
  });

  it("keeps each booking's own name when an email is shared", async () => {
    const mercy = await book("Mercy", 3);
    const aduke = await book("Aduke", 4);

    const rows = await db
      .select({ id: booking.id, name: booking.customerName })
      .from(booking)
      .where(eq(booking.businessId, businessId));
    const name = new Map(rows.map((r) => [r.id, r.name]));
    expect(name.get(mercy)).toBe("Mercy");
    expect(name.get(aduke)).toBe("Aduke");

    // One customer record, under the latest name.
    const people = await db
      .select({ name: customer.name })
      .from(customer)
      .where(eq(customer.businessId, businessId));
    expect(people).toEqual([{ name: "Aduke" }]);
  });
});
