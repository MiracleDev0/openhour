// A stand-in for Paystack's API and checkout page, for the end-to-end tests
// (plan §11: "Paystack mocked at the network boundary"). The app is started
// with PAYSTACK_API_URL pointing here, so its real Paystack code runs
// unchanged: it initializes, the "customer" pays on a checkout page, this
// sends a signed charge.success webhook, and verify and refund answer like
// Paystack does.
import { createHmac } from "node:crypto";
import { createServer } from "node:http";

const port = Number(process.env.STAND_IN_PORT ?? 4010);
const secret = process.env.PAYSTACK_SECRET_KEY;
if (!secret) throw new Error("PAYSTACK_SECRET_KEY is not set");

/** reference → { amount, email, callback, status, id } */
const transactions = new Map();
let nextId = 1;

const json = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
};

const readBody = (req) =>
  new Promise((resolve) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => resolve(data));
  });

const naira = (kobo) => `₦${(kobo / 100).toLocaleString("en-NG")}`;

async function sendWebhook(reference, tx) {
  const body = JSON.stringify({
    event: "charge.success",
    data: { reference, amount: tx.amount, currency: "NGN", id: tx.id },
  });
  const url = new URL("/api/webhooks/paystack", tx.callback);
  try {
    await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-paystack-signature": createHmac("sha512", secret)
          .update(body)
          .digest("hex"),
      },
      body,
    });
  } catch (error) {
    console.error("stand-in webhook failed", error);
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  const parts = url.pathname.split("/").filter(Boolean);

  if (url.pathname === "/health") return json(res, 200, { ok: true });

  // The checkout page the customer is sent to.
  if (parts[0] === "checkout" && parts[1]) {
    const reference = decodeURIComponent(parts[1]);
    const tx = transactions.get(reference);
    if (!tx) return json(res, 404, { status: false });
    if (req.method === "POST") {
      tx.status = "success";
      tx.paidAt = new Date().toISOString();
      // Like the real thing, the webhook comes a moment after the redirect.
      setTimeout(() => sendWebhook(reference, tx), 1500);
      const back = new URL(tx.callback);
      back.searchParams.set("trxref", reference);
      back.searchParams.set("reference", reference);
      res.writeHead(303, { Location: back.toString() });
      return res.end();
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Test checkout</title></head><body>
<main><h1>Test checkout</h1><p>${tx.email} pays ${naira(tx.amount)}</p>
<form method="post"><button type="submit">Pay ${naira(tx.amount)}</button></form>
</main></body></html>`);
  }

  // The API, which wants the secret key.
  if (req.headers.authorization !== `Bearer ${secret}`)
    return json(res, 401, { status: false, message: "Invalid key" });

  if (req.method === "POST" && url.pathname === "/transaction/initialize") {
    const body = JSON.parse(await readBody(req));
    transactions.set(body.reference, {
      id: nextId++,
      amount: body.amount,
      email: body.email,
      callback: body.callback_url,
      status: "ongoing",
      paidAt: null,
    });
    return json(res, 200, {
      status: true,
      message: "Authorization URL created",
      data: {
        authorization_url: `http://localhost:${port}/checkout/${encodeURIComponent(body.reference)}`,
        access_code: `ac_${body.reference}`,
        reference: body.reference,
      },
    });
  }

  if (
    req.method === "GET" &&
    parts[0] === "transaction" &&
    parts[1] === "verify"
  ) {
    const reference = decodeURIComponent(parts[2] ?? "");
    const tx = transactions.get(reference);
    if (!tx)
      return json(res, 400, {
        status: false,
        message: "Transaction reference not found",
      });
    return json(res, 200, {
      status: true,
      message: "Verification successful",
      data: {
        id: tx.id,
        status: tx.status,
        reference,
        amount: tx.amount,
        currency: "NGN",
        paid_at: tx.paidAt,
      },
    });
  }

  if (req.method === "POST" && url.pathname === "/refund") {
    return json(res, 200, {
      status: true,
      message: "Refund has been queued for processing",
      data: { id: nextId++, status: "pending" },
    });
  }

  return json(res, 404, { status: false, message: "Not found" });
}).listen(port, () => console.log(`Paystack stand-in on :${port}`));
