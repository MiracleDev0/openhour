import "server-only";
// The only file that talks to Paystack. Everything else goes through the
// Paystack type, so tests can pass a fake and swapping providers stays contained.
//
// PAYSTACK_API_URL is for the end-to-end tests, which point it at a local
// stand-in; it is never set in production.
import { createHmac, timingSafeEqual } from "node:crypto";

export type PaystackTransaction = {
  /** "success", "failed", "abandoned", "ongoing", "pending", "reversed"… */
  status: string;
  reference: string;
  /** In kobo. */
  amount: number;
  currency: string;
  paidAt: string | null;
  id: number;
};

export type Paystack = {
  initialize(input: {
    email: string;
    amountKobo: number;
    reference: string;
    callbackUrl: string;
    metadata: Record<string, unknown>;
  }): Promise<{ authorizationUrl: string; accessCode: string }>;
  verify(reference: string): Promise<PaystackTransaction>;
  refund(reference: string): Promise<{ id: number; status: string }>;
};

function secretKey() {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw new Error("PAYSTACK_SECRET_KEY is not set");
  return key;
}

const baseUrl = () => process.env.PAYSTACK_API_URL ?? "https://api.paystack.co";

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${baseUrl()}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${secretKey()}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => null)) as {
    status?: boolean;
    message?: string;
    data?: T;
  } | null;
  if (!res.ok || !body?.status || body.data === undefined) {
    throw new Error(
      `Paystack ${path.split("/")[1]} failed (${res.status}): ${body?.message ?? "no message"}`,
    );
  }
  return body.data;
}

export const paystack: Paystack = {
  async initialize({ email, amountKobo, reference, callbackUrl, metadata }) {
    const data = await call<{ authorization_url: string; access_code: string }>(
      "/transaction/initialize",
      {
        method: "POST",
        body: JSON.stringify({
          email,
          amount: amountKobo,
          currency: "NGN",
          reference,
          callback_url: callbackUrl,
          metadata,
        }),
      },
    );
    return {
      authorizationUrl: data.authorization_url,
      accessCode: data.access_code,
    };
  },

  async verify(reference) {
    const data = await call<{
      id: number;
      status: string;
      reference: string;
      amount: number;
      currency: string;
      paid_at: string | null;
    }>(`/transaction/verify/${encodeURIComponent(reference)}`);
    return {
      id: data.id,
      status: data.status,
      reference: data.reference,
      amount: data.amount,
      currency: data.currency,
      paidAt: data.paid_at,
    };
  },

  async refund(reference) {
    const data = await call<{ id: number; status: string }>("/refund", {
      method: "POST",
      body: JSON.stringify({ transaction: reference }),
    });
    return { id: data.id, status: data.status };
  },
};

/**
 * Paystack signs each webhook with HMAC-SHA512 of the raw body, keyed with
 * the secret key. Compared in constant time.
 */
export function isSignedByPaystack(
  rawBody: string,
  signature: string | null,
  secret: string,
): boolean {
  if (!signature || !/^[0-9a-f]{128}$/i.test(signature)) return false;
  const expected = createHmac("sha512", secret).update(rawBody).digest();
  return timingSafeEqual(expected, Buffer.from(signature, "hex"));
}
