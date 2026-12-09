# 002. Hold the time while the deposit is paid, with an expiry

**Status:** accepted

## Context

Some services take a deposit, paid on Paystack's checkout page. Paying takes a minute or two, and the customer may give up halfway. During that time, two things must be true:

- Nobody else can take the time the customer chose.
- If they never pay, the time comes back quickly.

Paystack confirms a payment by webhook, which can arrive late, twice, or after the customer has returned to the site.

## Decision

Choosing a time for a service with a deposit creates a booking with status `held` and a `hold_expires_at` 10 minutes ahead. Held bookings count in the exclusion constraint ([ADR 001](001-exclusion-constraint.md)), so the time is reserved the moment it's chosen.

- An Inngest function sleeps until the hold runs out, then expires the booking if it's still held. Paying cancels the wait.
- The timer doesn't have to be on time. Availability ignores holds that have run out, and the next booking for that person expires them in its own transaction before inserting.
- Payment is settled in one function, `settlePayment`, reached from both the webhook and the customer's return from checkout. It asks Paystack's verify endpoint for the amount and currency, never trusting the browser, and is safe to run twice or both ways at once.
- If the money arrives after the hold has expired, the booking is confirmed if the time is still free. If someone else has taken it, the deposit is refunded automatically.

## Alternatives considered

- **Take the payment first, then book.** The customer can pay for a time that's gone by the time they come back, leaving a refund and an apology as the normal case rather than the rare one.
- **Book first, as confirmed, and cancel if unpaid.** Other customers see a confirmed booking that may vanish, and the owner's diary fills with bookings that aren't real.
- **Hold without an expiry, cleared by a cron job.** Times stay locked until the next run, and the cron must find every lapsed hold. Here the hold expires on its own in every read, and the timer only tidies up.

## Consequences

- A customer who abandons checkout blocks the time for at most 10 minutes.
- The booking state machine has more states (`held`, `expired`) and transitions, all in one pure module with its own tests ([`src/core/booking-state.ts`](../../src/core/booking-state.ts)).
- Late payments are a handled case with an automatic refund, not a support ticket.
- Covered against a real database in [`tests/integration/payments.test.ts`](../../tests/integration/payments.test.ts) and [`tests/integration/booking-race.test.ts`](../../tests/integration/booking-race.test.ts).
