// Deposits against a real Postgres (docs/plan.md §7.4): on-time and late
// payments, refunds, and webhooks that arrive twice or unsigned. Paystack
// itself is a fake that remembers what it was asked.
import { createHmac, randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bookSlot, cancelBooking, type BookSlotInput } from "@/server/booking";
import type { Database } from "@/server/db";
import * as schema from "@/server/db/schema";
import type { Paystack } from "@/server/paystack";
import {
  handlePaystackWebhook,
  sendDueRefunds,
  settlePayment,
} from "@/server/payments";

const {
  booking,
  bookingEvent,
  business,
  customer,
  organization,
  payment,
  service,
  staff,
  webhookEvent,
} = schema;

const url = process.env.DATABASE_URL;
const pool = url ? new Pool({ connectionString: url, max: 20 }) : null;
const db = pool ? (drizzle(pool, { schema }) as Database) : null;

const SECRET = "sk_test_fake_for_integration_tests";
const DEPOSIT = 500_000;
const businessId = randomUUID();
let ada = "";
let svc: BookSlotInput["service"];

// Days a year ahead, in a business of its own.
const year = new Date().getUTCFullYear() + 1;
let dayN = 0;
/** A fresh day for each test, so tests can't clash with each other. */
const freshDay = () => {
  dayN += 1;
  return (hh: number) => new Date(Date.UTC(year, 1, dayN, hh - 1));
};

function fakePaystack() {
  const paid = new Map<string, { status: string; amount: number }>();
  const calls = { verify: 0, refunds: [] as string[] };
  let refundFails = false;
  const client: Paystack = {
    async initialize() {
      return { authorizationUrl: "https://checkout.test/pay", accessCode: "x" };
    },
    async verify(reference) {
      calls.verify += 1;
      const p = paid.get(reference) ?? { status: "abandoned", amount: 0 };
      return {
        id: 1,
        reference,
        status: p.status,
        amount: p.amount,
        currency: "NGN",
        paidAt: new Date().toISOString(),
      };
    },
    async refund(reference) {
      if (refundFails) throw new Error("Paystack is down");
      calls.refunds.push(reference);
      return { id: 77, status: "pending" };
    },
  };
  return {
    client,
    calls,
    pay: (reference: string, amount = DEPOSIT) =>
      paid.set(reference, { status: "success", amount }),
    failRefunds: (fail: boolean) => {
      refundFails = fail;
    },
  };
}

let n = 0;
/** A held booking with a pending deposit payment. */
async function heldBooking(start: Date, holdMinutes = 10) {
  n += 1;
  const result = await bookSlot(db!, {
    businessId,
    staffId: ada,
    service: svc,
    start,
    customer: {
      name: `Payer ${n}`,
      email: `payer-${n}@example.com`,
      phone: "0803 123 4567",
    },
    status: "held",
    holdExpiresAt: new Date(Date.now() + holdMinutes * 60_000),
    manageTokenHash: randomUUID(),
    idempotencyKey: randomUUID(),
    source: { via: "payments-test" },
  });
  if (!result.ok) throw new Error("couldn't hold the slot");
  const reference = `oh-test-${randomUUID()}`;
  await db!
    .insert(payment)
    .values({ bookingId: result.bookingId, reference, amountKobo: DEPOSIT });
  return { bookingId: result.bookingId, reference };
}

const statusOf = async (bookingId: string) =>
  (
    await db!
      .select({ status: booking.status })
      .from(booking)
      .where(eq(booking.id, bookingId))
  )[0].status;

const paymentOf = async (reference: string) =>
  (
    await db!
      .select({ status: payment.status })
      .from(payment)
      .where(eq(payment.reference, reference))
  )[0].status;

const eventsOf = async (bookingId: string) =>
  (
    await db!
      .select({ type: bookingEvent.type })
      .from(bookingEvent)
      .where(eq(bookingEvent.bookingId, bookingId))
  ).map((e) => e.type);

/** Lets the hold run out, as the timer would. */
const expire = (bookingId: string) =>
  db!
    .update(booking)
    .set({ status: "expired" })
    .where(eq(booking.id, bookingId));

const signed = (body: string) =>
  createHmac("sha512", SECRET).update(body).digest("hex");

const chargeSuccess = (reference: string) =>
  JSON.stringify({ event: "charge.success", data: { reference } });

describe.skipIf(!db)("deposits against a real database", () => {
  beforeAll(async () => {
    await db!.insert(organization).values({
      id: businessId,
      name: "Payments Test",
      slug: `payments-test-${businessId.slice(0, 8)}`,
    });
    await db!.insert(business).values({ id: businessId });
    const [a] = await db!
      .insert(staff)
      .values({ businessId, displayName: "Ada" })
      .returning({ id: staff.id });
    ada = a.id;
    const [s] = await db!
      .insert(service)
      .values({
        businessId,
        name: "Bridal",
        durationMin: 60,
        priceKobo: 2_000_000,
        depositKobo: DEPOSIT,
      })
      .returning();
    svc = s;
  });

  afterAll(async () => {
    if (!db) return;
    const ids = db
      .select({ id: booking.id })
      .from(booking)
      .where(eq(booking.businessId, businessId));
    await db.delete(payment).where(inArray(payment.bookingId, ids));
    await db.delete(booking).where(eq(booking.businessId, businessId));
    await db.delete(customer).where(eq(customer.businessId, businessId));
    await db.delete(organization).where(eq(organization.id, businessId));
    await db
      .delete(webhookEvent)
      .where(inArray(webhookEvent.eventKey, webhookKeys));
    await pool!.end();
  });

  const webhookKeys: string[] = [];

  describe("the owner cancels", () => {
    it("refunds a paid deposit in full", async () => {
      const at = freshDay();
      const ps = fakePaystack();
      const { bookingId, reference } = await heldBooking(at(10));
      ps.pay(reference);
      await settlePayment(db!, ps.client, reference, "return");

      expect(
        await cancelBooking(db!, {
          bookingId,
          businessId,
          actor: { type: "owner" },
          reason: "Stylist is ill",
          refundDeposit: true,
        }),
      ).toEqual({ ok: true, refundKobo: DEPOSIT });
      expect(await paymentOf(reference)).toBe("refund_due");

      expect(await sendDueRefunds(db!, ps.client, bookingId)).toBe(1);
      expect(await paymentOf(reference)).toBe("refunded");
      expect(ps.calls.refunds).toEqual([reference]);
      expect(await eventsOf(bookingId)).toEqual(
        expect.arrayContaining(["cancelled", "refund_due", "refunded"]),
      );
      // Running it again sends nothing more.
      expect(await sendDueRefunds(db!, ps.client, bookingId)).toBe(0);
      expect(ps.calls.refunds).toHaveLength(1);
    });

    it("keeps the refund due if Paystack is down, and sends it on retry", async () => {
      const at = freshDay();
      const ps = fakePaystack();
      const { bookingId, reference } = await heldBooking(at(10));
      ps.pay(reference);
      await settlePayment(db!, ps.client, reference, "return");
      await cancelBooking(db!, {
        bookingId,
        businessId,
        actor: { type: "owner" },
        refundDeposit: true,
      });

      ps.failRefunds(true);
      await expect(sendDueRefunds(db!, ps.client, bookingId)).rejects.toThrow(
        "Paystack is down",
      );
      expect(await paymentOf(reference)).toBe("refund_due");

      ps.failRefunds(false);
      expect(await sendDueRefunds(db!, ps.client, bookingId)).toBe(1);
      expect(await paymentOf(reference)).toBe("refunded");
    });

    it("keeps the deposit when the customer cancels inside the window", async () => {
      const at = freshDay();
      const ps = fakePaystack();
      const { bookingId, reference } = await heldBooking(at(10));
      ps.pay(reference);
      await settlePayment(db!, ps.client, reference, "return");
      expect(
        await cancelBooking(db!, {
          bookingId,
          businessId,
          actor: { type: "customer" },
          keepDeposit: true,
        }),
      ).toEqual({ ok: true, keptKobo: DEPOSIT });
      expect(await paymentOf(reference)).toBe("success");
      expect(await sendDueRefunds(db!, ps.client, bookingId)).toBe(0);
      expect(ps.calls.refunds).toEqual([]);
    });

    it("has nothing to refund when the deposit wasn't paid", async () => {
      const at = freshDay();
      const { bookingId, reference } = await heldBooking(at(10));
      expect(
        await cancelBooking(db!, {
          bookingId,
          businessId,
          actor: { type: "owner" },
          refundDeposit: true,
        }),
      ).toEqual({ ok: true });
      expect(await paymentOf(reference)).toBe("pending");
      expect(await statusOf(bookingId)).toBe("cancelled");
    });
  });

  it("confirms a held booking once the deposit is paid", async () => {
    const at = freshDay();
    const ps = fakePaystack();
    const { bookingId, reference } = await heldBooking(at(10));
    ps.pay(reference);

    expect(await settlePayment(db!, ps.client, reference, "return")).toBe(
      "confirmed",
    );
    expect(await statusOf(bookingId)).toBe("confirmed");
    expect(await paymentOf(reference)).toBe("success");
    expect(await eventsOf(bookingId)).toEqual(
      expect.arrayContaining(["created", "paid"]),
    );
  });

  it("settles a payment once, however many times it's reported at once", async () => {
    const at = freshDay();
    const ps = fakePaystack();
    const { bookingId, reference } = await heldBooking(at(10));
    ps.pay(reference);

    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        settlePayment(db!, ps.client, reference, "webhook"),
      ),
    );
    expect(results.filter((r) => r === "confirmed")).toHaveLength(1);
    expect(results.filter((r) => r === "already")).toHaveLength(5);
    expect(
      (await eventsOf(bookingId)).filter((e) => e === "paid"),
    ).toHaveLength(1);
  });

  it("leaves the booking held when Paystack hasn't been paid", async () => {
    const at = freshDay();
    const ps = fakePaystack();
    const { bookingId, reference } = await heldBooking(at(10));

    expect(await settlePayment(db!, ps.client, reference, "return")).toBe(
      "not_paid",
    );
    expect(await statusOf(bookingId)).toBe("held");
  });

  it("won't confirm on the wrong amount", async () => {
    const at = freshDay();
    const ps = fakePaystack();
    const { bookingId, reference } = await heldBooking(at(10));
    ps.pay(reference, 100);

    expect(await settlePayment(db!, ps.client, reference, "webhook")).toBe(
      "mismatch",
    );
    expect(await statusOf(bookingId)).toBe("held");
    expect(await paymentOf(reference)).toBe("pending");
  });

  it("confirms a late payment when the time is still free", async () => {
    const at = freshDay();
    const ps = fakePaystack();
    const { bookingId, reference } = await heldBooking(at(10));
    await expire(bookingId);
    ps.pay(reference);

    expect(await settlePayment(db!, ps.client, reference, "webhook")).toBe(
      "confirmed",
    );
    expect(await statusOf(bookingId)).toBe("confirmed");
    expect(await eventsOf(bookingId)).toContain("paid_late");
    expect(ps.calls.refunds).toEqual([]);
  });

  it("confirms a late payment when the only thing in the way is a hold that ran out", async () => {
    const start = freshDay()(10);
    const ps = fakePaystack();
    const late = await heldBooking(start);
    await expire(late.bookingId);
    // Someone else held the time and didn't pay, and their timer hasn't fired.
    const rival = await heldBooking(start, -1);
    ps.pay(late.reference);

    expect(await settlePayment(db!, ps.client, late.reference, "webhook")).toBe(
      "confirmed",
    );
    expect(await statusOf(late.bookingId)).toBe("confirmed");
    expect(await statusOf(rival.bookingId)).toBe("expired");
    expect(await eventsOf(rival.bookingId)).toContain("expired");
    expect(ps.calls.refunds).toEqual([]);
  });

  it("refunds a late payment while someone else's hold is still running", async () => {
    const start = freshDay()(10);
    const ps = fakePaystack();
    const late = await heldBooking(start);
    await expire(late.bookingId);
    const rival = await heldBooking(start);
    ps.pay(late.reference);

    expect(await settlePayment(db!, ps.client, late.reference, "webhook")).toBe(
      "refunded",
    );
    expect(await statusOf(late.bookingId)).toBe("expired");
    expect(await statusOf(rival.bookingId)).toBe("held");
  });

  it("refunds a late payment when someone else took the time", async () => {
    const at = freshDay();
    const ps = fakePaystack();
    // Paid with a hold that ran out a minute ago...
    const { bookingId, reference } = await heldBooking(at(10), -1);
    // ...and meanwhile someone else booked 10:00, which expired the hold.
    const other = await bookSlot(db!, {
      businessId,
      staffId: ada,
      service: { ...svc, depositKobo: 0 },
      start: at(10),
      customer: { name: "Quick", email: "quick@example.com", phone: "0803" },
      status: "confirmed",
      manageTokenHash: randomUUID(),
      idempotencyKey: randomUUID(),
      source: { via: "payments-test" },
    });
    expect(other.ok).toBe(true);
    expect(await statusOf(bookingId)).toBe("expired");
    ps.pay(reference);

    expect(await settlePayment(db!, ps.client, reference, "webhook")).toBe(
      "refunded",
    );
    expect(ps.calls.refunds).toEqual([reference]);
    expect(await statusOf(bookingId)).toBe("expired");
    expect(await paymentOf(reference)).toBe("refunded");
    expect(await eventsOf(bookingId)).toEqual(
      expect.arrayContaining(["expired", "refund_due", "refunded"]),
    );

    // Told again: no second refund.
    expect(await settlePayment(db!, ps.client, reference, "webhook")).toBe(
      "already",
    );
    expect(ps.calls.refunds).toEqual([reference]);
  });

  it("refunds a second payment for a booking that's already paid", async () => {
    const at = freshDay();
    const ps = fakePaystack();
    const { bookingId, reference } = await heldBooking(at(10));
    const second = `oh-test-${randomUUID()}`;
    await db!
      .insert(payment)
      .values({ bookingId, reference: second, amountKobo: DEPOSIT });
    ps.pay(reference);
    ps.pay(second);

    expect(await settlePayment(db!, ps.client, reference, "webhook")).toBe(
      "confirmed",
    );
    expect(await settlePayment(db!, ps.client, second, "webhook")).toBe(
      "refunded",
    );
    expect(ps.calls.refunds).toEqual([second]);
    expect(await statusOf(bookingId)).toBe("confirmed");
  });

  it("keeps a refund due if Paystack fails, and sends it on the next try", async () => {
    const at = freshDay();
    const ps = fakePaystack();
    const { bookingId, reference } = await heldBooking(at(10));
    await db!
      .update(booking)
      .set({ status: "cancelled" })
      .where(eq(booking.id, bookingId));
    ps.pay(reference);
    ps.failRefunds(true);

    await expect(
      settlePayment(db!, ps.client, reference, "webhook"),
    ).rejects.toThrow("Paystack is down");
    expect(await paymentOf(reference)).toBe("refund_due");

    ps.failRefunds(false);
    expect(await settlePayment(db!, ps.client, reference, "webhook")).toBe(
      "refunded",
    );
    expect(ps.calls.refunds).toEqual([reference]);
  });

  describe("the webhook", () => {
    it("refuses anything not signed with the secret key", async () => {
      const at = freshDay();
      const ps = fakePaystack();
      const { bookingId, reference } = await heldBooking(at(10));
      ps.pay(reference);
      const body = chargeSuccess(reference);

      for (const signature of [
        null,
        "nonsense",
        createHmac("sha512", "sk_test_someone_else").update(body).digest("hex"),
        signed(body.replace("charge", "Charge")),
      ]) {
        expect(
          await handlePaystackWebhook(db!, ps.client, {
            rawBody: body,
            signature,
            secret: SECRET,
          }),
        ).toEqual({ status: 401, note: "bad signature" });
      }
      expect(ps.calls.verify).toBe(0);
      expect(await statusOf(bookingId)).toBe("held");
    });

    it("confirms once, and treats a repeat delivery as a no-op", async () => {
      const at = freshDay();
      const ps = fakePaystack();
      const { bookingId, reference } = await heldBooking(at(10));
      webhookKeys.push(`charge.success:${reference}`);
      ps.pay(reference);
      const body = chargeSuccess(reference);
      const deliver = () =>
        handlePaystackWebhook(db!, ps.client, {
          rawBody: body,
          signature: signed(body),
          secret: SECRET,
        });

      expect(await deliver()).toEqual({ status: 200, note: "confirmed" });
      expect(await deliver()).toEqual({ status: 200, note: "duplicate" });
      expect(ps.calls.verify).toBe(1);
      expect(await statusOf(bookingId)).toBe("confirmed");
    });

    it("tries again if the last delivery didn't finish", async () => {
      const at = freshDay();
      const ps = fakePaystack();
      const { bookingId, reference } = await heldBooking(at(10));
      const key = `charge.success:${reference}`;
      webhookKeys.push(key);
      // A delivery that was recorded, then failed before it was processed.
      await db!
        .insert(webhookEvent)
        .values({ provider: "paystack", eventKey: key });
      ps.pay(reference);
      const body = chargeSuccess(reference);

      expect(
        await handlePaystackWebhook(db!, ps.client, {
          rawBody: body,
          signature: signed(body),
          secret: SECRET,
        }),
      ).toEqual({ status: 200, note: "confirmed" });
      expect(await statusOf(bookingId)).toBe("confirmed");
    });

    it("ignores other events and transactions that aren't ours", async () => {
      const ps = fakePaystack();
      const other = JSON.stringify({
        event: "transfer.success",
        data: { reference: "x" },
      });
      expect(
        await handlePaystackWebhook(db!, ps.client, {
          rawBody: other,
          signature: signed(other),
          secret: SECRET,
        }),
      ).toEqual({ status: 200, note: "ignored" });

      const stranger = `not-ours-${randomUUID()}`;
      webhookKeys.push(`charge.success:${stranger}`);
      const body = chargeSuccess(stranger);
      expect(
        await handlePaystackWebhook(db!, ps.client, {
          rawBody: body,
          signature: signed(body),
          secret: SECRET,
        }),
      ).toEqual({ status: 200, note: "unknown" });
      expect(ps.calls.verify).toBe(0);
    });
  });
});
