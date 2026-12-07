// Paystack calls this when a payment succeeds. Set it as the webhook URL in
// the Paystack dashboard: https://<your site>/api/webhooks/paystack
import { db } from "@/server/db";
import { paystack } from "@/server/paystack";
import { handlePaystackWebhook } from "@/server/payments";

export async function POST(request: Request) {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) return new Response("Payments aren't set up", { status: 503 });

  // The signature covers the exact bytes sent, so read the body as text.
  const rawBody = await request.text();
  try {
    const { status, note } = await handlePaystackWebhook(db, paystack, {
      rawBody,
      signature: request.headers.get("x-paystack-signature"),
      secret,
    });
    if (status !== 200) console.warn("paystack webhook refused", { note });
    return new Response(null, { status });
  } catch (error) {
    // Paystack retries until it gets a 200.
    console.error("paystack webhook failed", error);
    return new Response(null, { status: 500 });
  }
}
