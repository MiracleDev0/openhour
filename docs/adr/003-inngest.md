# 003. Inngest for timers, emails and retries

**Status:** accepted

## Context

A lot of the app's work happens later, or must survive a failure:

- expiring a deposit hold after 10 minutes
- a reminder 24 hours before each appointment, cancelled if the booking is
- confirmation, move and cancellation emails, retried if Gmail fails
- refunds retried if Paystack is down
- rebuilding the demo every night

The app runs on Vercel, where a function lives for one request. Nothing can sleep for a day or keep a queue in memory.

## Decision

Background work runs as [Inngest](https://www.inngest.com) functions, served from `/api/inngest`. The app sends an event (for example `booking/confirmed`) and Inngest runs the function: retrying failed steps, sleeping until a time, and cancelling a run when a matching event arrives (for example, a cancellation stops the reminder).

Every function re-reads the booking before acting, so a run that was overtaken by a change (a move, a cancellation) does nothing instead of sending something stale.

## Alternatives considered

- **A queue with a worker (BullMQ and Redis).** Needs a server running all the time and a Redis to host, which the free tiers this project uses don't give.
- **Vercel cron with a "due jobs" table.** The free plan runs cron jobs once a day, far too coarse for a 10-minute hold, and each job would need its own polling, locking and retry logic.
- **Sending emails inside the request.** A slow or failing Gmail would slow or fail the booking itself, with no retry.

## Consequences

- Durable timers and retries with nothing extra to host.
- Inngest only runs functions it has been told about. When new functions weren't registered after a deploy, their events arrived with no run, so emails silently didn't send. The fix is a GitHub workflow that waits for each deploy to go live (`/api/version` reports the commit) and then asks Inngest to read the function list again.
- Local test runs set `NO_BACKGROUND_JOBS`, so test bookings never reach the real Inngest. The functions are tested with Inngest's test engine against a real database and a fake inbox ([`tests/integration/notifications.test.ts`](../../tests/integration/notifications.test.ts)).
