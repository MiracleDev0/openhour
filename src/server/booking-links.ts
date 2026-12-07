import "server-only";
// The private link to a booking's page. The token is derived from the
// booking's idempotency key, so it can be rebuilt (for an email, say) without
// ever being stored; only its hash is in the database.
import { createHmac } from "node:crypto";
import { absoluteUrl } from "./site-url";

export function bookingLinkToken(businessId: string, key: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  return createHmac("sha256", secret)
    .update(`booking-link:${businessId}:${key}`)
    .digest("base64url");
}

export const bookingPath = (slug: string, token: string) =>
  `/${slug}/booked/${token}`;

export const bookingUrl = (slug: string, token: string) =>
  absoluteUrl(bookingPath(slug, token));
