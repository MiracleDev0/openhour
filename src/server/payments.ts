import "server-only";
// Deposits (docs/plan.md §7.4). A booking that needs a deposit is created
// held; paying confirms it. Paystack's word arrives two ways, the signed
// webhook and the customer coming back from checkout, and both end up in
// settlePayment, which asks Paystack itself rather than trusting either.
// Running it twice, or both ways at once, changes nothing the second time.
import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { transition } from "@/core/booking-state";
import { expireLapsedHolds } from "./booking";
import type { Database } from "./db";
import { booking, bookingEvent, payment, webhookEvent } from "./db/schema";
import { emit } from "./jobs/client";
import { announceBooking } from "./realtime";
import { isSignedByPaystack, type Paystack } from "./paystack";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Postgres error code, looking through Drizzle's wrapper. */
function pgCode(error: unknown): string | undefined {
  const cause = (error as { cause?: unknown })?.cause ?? error;
  return (cause as { code?: string } | null)?.code;
}

/**
 * A checkout link for a held booking's deposit. Reuses the last one if the
 * customer comes back to pay, so one booking doesn't pile up transactions.
 */
export async function startCheckout(
  db: Database,
  paystack: Paystack,
  input: {
    bookingId: string;
    amountKobo: number;
    email: string;
    callbackUrl: string;
    metadata: Record<string, unknown>;
  },
): Promise<string> {
  const [open] = await db
    .select({ providerData: payment.providerData })
    .from(payment)
    .where(
      and(
        eq(payment.bookingId, input.bookingId),
        eq(payment.status, "pending"),
      ),
    )
    .orderBy(desc(payment.createdAt))
    .limit(1);
  const known = open?.providerData.authorizationUrl;
  if (typeof known === "string") return known;

  const reference = `oh-${randomUUID()}`;
  await db.insert(payment).values({
    bookingId: input.bookingId,
    reference,
    amountKobo: input.amountKobo,
  });
  const checkout = await paystack.initialize({
    email: input.email,
    amountKobo: input.amountKobo,
    reference,
    callbackUrl: input.callbackUrl,
    metadata: { ...input.metadata, bookingId: input.bookingId },
  });
  await db
    .update(payment)
    .set({
      providerData: {
        authorizationUrl: checkout.authorizationUrl,
        accessCode: checkout.accessCode,
      },
    })
    .where(eq(payment.reference, reference));
  return checkout.authorizationUrl;
}

export type Settlement =
  /** Not one of ours (Paystack sends every transaction on the account). */
  | "unknown"
  /** Paystack doesn't have a successful payment for it (yet). */
  | "not_paid"
  /** Paid, but not the amount we asked for. Left for a person to look at. */
  | "mismatch"
  | "confirmed"
  /** Paid, but the booking couldn't be kept, so the money went back. */
  | "refunded"
  /** Settled before; nothing changed. */
  | "already";

/**
 * Records a payment Paystack says succeeded, and confirms its booking:
 *
 * - still held (even if the hold just ran out): confirm it;
 * - expired, and the time is still free: confirm it late;
 * - expired and taken since, cancelled, or already paid for: refund.
 */
export async function settlePayment(
  db: Database,
  paystack: Paystack,
  reference: string,
  via: "webhook" | "return",
): Promise<Settlement> {
  const [known] = await db
    .select({ status: payment.status, amountKobo: payment.amountKobo })
    .from(payment)
    .where(eq(payment.reference, reference));
  if (!known) return "unknown";
  if (known.status === "refund_due")
    return (await refundPayment(db, paystack, reference))
      ? "refunded"
      : "already";
  if (known.status !== "pending" && known.status !== "failed") return "already";

  const paid = await paystack.verify(reference);
  if (paid.status !== "success") {
    if (paid.status === "failed") {
      await db
        .update(payment)
        .set({ status: "failed" })
        .where(
          and(eq(payment.reference, reference), eq(payment.status, "pending")),
        );
    }
    return "not_paid";
  }
  if (paid.amount !== known.amountKobo || paid.currency !== "NGN") {
    console.error("payment amount mismatch", {
      reference,
      expected: known.amountKobo,
      got: paid.amount,
      currency: paid.currency,
    });
    await db
      .update(payment)
      .set({ providerData: { mismatch: paid } })
      .where(eq(payment.reference, reference));
    return "mismatch";
  }

  const outcome = await db.transaction(async (tx) => {
    // Claim the payment; whoever gets here second finds nothing to claim.
    const [claimed] = await tx
      .update(payment)
      .set({
        status: "success",
        paidAt: paid.paidAt ? new Date(paid.paidAt) : new Date(),
      })
      .where(
        and(
          eq(payment.reference, reference),
          inArray(payment.status, ["pending", "failed"]),
        ),
      )
      .returning({ bookingId: payment.bookingId });
    if (!claimed) return "already" as const;

    const [b] = await tx
      .select({
        id: booking.id,
        status: booking.status,
        staffId: booking.staffId,
      })
      .from(booking)
      .where(eq(booking.id, claimed.bookingId))
      .for("update");
    const data = { reference, via, amountKobo: paid.amount };

    if (b.status === "held") {
      await move(tx, b.id, "confirm", "paid", data);
      return "confirmed" as const;
    }
    if (b.status === "expired") {
      try {
        // A savepoint: if the time was taken, only this part rolls back.
        await tx.transaction(async (sp) => {
          await expireLapsedHolds(sp, b.staffId, new Date());
          await move(sp, b.id, "confirm_late", "paid_late", data);
        });
        return "confirmed" as const;
      } catch (error) {
        if (pgCode(error) !== "23P01") throw error;
      }
    }

    // Can't keep it: expired and taken, cancelled, or paid twice.
    await tx
      .update(payment)
      .set({ status: "refund_due" })
      .where(eq(payment.reference, reference));
    await tx.insert(bookingEvent).values({
      bookingId: b.id,
      type: "refund_due",
      actorType: "system",
      data: { ...data, bookingStatus: b.status },
    });
    return "refund" as const;
  });

  if (outcome === "confirmed") {
    // After the commit: stops the hold timer for this booking.
    const [paidFor] = await db
      .select({ bookingId: payment.bookingId })
      .from(payment)
      .where(eq(payment.reference, reference));
    await emit({
      name: "booking/confirmed",
      data: { bookingId: paidFor.bookingId },
    });
    await emit({
      name: "booking/team",
      data: { bookingId: paidFor.bookingId },
    });
    await announceBooking(db, paidFor.bookingId, "updated");
  }
  if (outcome !== "refund") return outcome;
  await refundPayment(db, paystack, reference);
  return "refunded";
}

/** Moves a booking along the state machine and records it. */
async function move(
  tx: Tx,
  bookingId: string,
  action: "confirm" | "confirm_late",
  type: string,
  data: Record<string, unknown>,
) {
  const from = action === "confirm" ? "held" : "expired";
  const step = transition(from, action);
  if (!step.ok) throw new Error(step.reason);
  const [moved] = await tx
    .update(booking)
    .set({ status: step.to, holdExpiresAt: null })
    .where(and(eq(booking.id, bookingId), eq(booking.status, from)))
    .returning({ id: booking.id });
  if (!moved) throw new Error(`booking ${bookingId} wasn't ${from}`);
  await tx.insert(bookingEvent).values({
    bookingId,
    type,
    fromStatus: step.from,
    toStatus: step.to,
    actorType: "system",
    data,
  });
}

/**
 * Sends a refund that's due. The row lock means two callers can't both send
 * it; if Paystack fails, the payment stays refund_due and the next webhook
 * retry (or the customer's page) tries again.
 */
async function refundPayment(
  db: Database,
  paystack: Paystack,
  reference: string,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [due] = await tx
      .select({
        bookingId: payment.bookingId,
        providerData: payment.providerData,
      })
      .from(payment)
      .where(
        and(eq(payment.reference, reference), eq(payment.status, "refund_due")),
      )
      .for("update", { skipLocked: true });
    if (!due) return false;
    const refund = await paystack.refund(reference);
    await tx
      .update(payment)
      .set({
        status: "refunded",
        providerData: { ...due.providerData, refund },
      })
      .where(eq(payment.reference, reference));
    await tx.insert(bookingEvent).values({
      bookingId: due.bookingId,
      type: "refunded",
      actorType: "system",
      data: { reference, refundId: refund.id },
    });
    return true;
  });
}

/**
 * The webhook, minus HTTP. Returns the status code to send: Paystack retries
 * anything that isn't 200, which is what we want when settling fails.
 */
export async function handlePaystackWebhook(
  db: Database,
  paystack: Paystack,
  {
    rawBody,
    signature,
    secret,
  }: { rawBody: string; signature: string | null; secret: string },
): Promise<{ status: 200 | 400 | 401; note: string }> {
  // Checked against the raw bytes, before anything is parsed.
  if (!isSignedByPaystack(rawBody, signature, secret))
    return { status: 401, note: "bad signature" };

  let event: { event?: unknown; data?: { reference?: unknown } };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return { status: 400, note: "not JSON" };
  }
  const reference = event.data?.reference;
  if (event.event !== "charge.success" || typeof reference !== "string")
    return { status: 200, note: "ignored" };

  const key = `${event.event}:${reference}`;
  const [fresh] = await db
    .insert(webhookEvent)
    .values({ provider: "paystack", eventKey: key })
    .onConflictDoNothing()
    .returning({ id: webhookEvent.id });
  if (!fresh) {
    const [seen] = await db
      .select({ processedAt: webhookEvent.processedAt })
      .from(webhookEvent)
      .where(
        and(
          eq(webhookEvent.provider, "paystack"),
          eq(webhookEvent.eventKey, key),
        ),
      );
    if (seen?.processedAt) return { status: 200, note: "duplicate" };
    // Seen but not finished last time: settle again (it's safe to).
  }

  const outcome = await settlePayment(db, paystack, reference, "webhook");
  await db
    .update(webhookEvent)
    .set({ processedAt: new Date() })
    .where(
      and(
        eq(webhookEvent.provider, "paystack"),
        eq(webhookEvent.eventKey, key),
      ),
    );
  return { status: 200, note: outcome };
}

/**
 * Sends every refund still due on a booking, such as a deposit freed by
 * cancelling. Safe to call again: each refund is sent once. Returns how many
 * went out; throws if Paystack fails, so the caller can retry.
 */
export async function sendDueRefunds(
  db: Database,
  paystack: Paystack,
  bookingId: string,
): Promise<number> {
  const due = await db
    .select({ reference: payment.reference })
    .from(payment)
    .where(
      and(eq(payment.bookingId, bookingId), eq(payment.status, "refund_due")),
    );
  let sent = 0;
  for (const { reference } of due)
    if (await refundPayment(db, paystack, reference)) sent += 1;
  return sent;
}
