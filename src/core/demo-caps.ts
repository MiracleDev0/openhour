// Demo businesses email real people, so each visitor gets a few emails a day
// and the demo as a whole stays well inside the mail provider's limits.

export const DEMO_EMAIL_CAPS = {
  /** Booking emails one address can receive in a day. */
  perEmail: 5,
  /** Booking emails one visitor (by IP address) can trigger in a day. */
  perIp: 7,
  /** Booking emails across all the demo businesses in a day. */
  total: 100,
} as const;

export type DemoEmailCaps = { perEmail: number; perIp: number; total: number };

/** Demo bookings in the last 24 hours that were emailed. */
export type DemoEmailCounts = { email: number; ip: number; total: number };

export type DemoEmailDecision =
  { send: true } | { send: false; reason: "email" | "ip" | "total" };

/** Whether one more demo booking may email its customer. */
export function demoEmailDecision(
  counts: DemoEmailCounts,
  caps: DemoEmailCaps = DEMO_EMAIL_CAPS,
): DemoEmailDecision {
  if (counts.total >= caps.total) return { send: false, reason: "total" };
  if (counts.email >= caps.perEmail) return { send: false, reason: "email" };
  if (counts.ip >= caps.perIp) return { send: false, reason: "ip" };
  return { send: true };
}
