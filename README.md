# OpenHour

Booking and payments for people who work by the hour: salons, barbers, make-up artists, tailors, physios. Customers book and pay a deposit from one link on their phone. The owner sees the booking arrive on a live diary.

**Live:** [openhour-nine.vercel.app](https://openhour-nine.vercel.app) · **[Try the demo](https://openhour-nine.vercel.app/#demo)**: book as a customer, or open a sample business's dashboard. No sign-up, and deposits use Paystack's test card.

<p>
  <img src="docs/screenshots/phone-times.png" alt="Choosing a time for Soft glam on a phone" width="250">
  &nbsp;
  <img src="docs/screenshots/dashboard-today.png" alt="The owner's Today view: a column per staff member, with the day's bookings" width="560">
</p>

<details>
<summary>More screens</summary>
<br>
<p>
  <img src="docs/screenshots/phone-details.png" alt="Entering name, email and phone" width="220">
  <img src="docs/screenshots/phone-booked.png" alt="The confirmation page" width="220">
  <img src="docs/screenshots/phone-dashboard.png" alt="The owner&#39;s Today view on a phone" width="220">
</p>
<p>
  <img src="docs/screenshots/dashboard-booking.png" alt="A booking open beside the diary, with its history" width="720">
</p>
<p>
  <img src="docs/screenshots/dashboard-calendar.png" alt="One person&#39;s week in the calendar" width="720">
</p>
<p>
  <img src="docs/screenshots/dashboard-bookings.png" alt="The bookings list, filtered to upcoming" width="720">
</p>
</details>

## What it does

- **For customers:** pick a service, a person (or anyone), a day and a free time; pay a deposit if there is one; get a confirmation email with a calendar file and a private link to move or cancel.
- **For the business:**
  - A live Today diary, a week calendar, and a searchable bookings list.
  - A record for every customer.
  - Walk-ins and phone bookings added at the desk.
  - Owner, manager and staff roles.
  - Time off, suspensions and leavers, with their bookings handed to a free colleague or cancelled with an apology.
- **Emails** for confirmations, reminders the day before, moves, cancellations (with the nearest free times to rebook), and the team's own copies.

## Engineering highlights

**Double-booking is impossible, not just unlikely.** A Postgres exclusion constraint refuses two held or confirmed bookings for one person whose times overlap, set-up and clean-up included, so two customers clicking the same slot at the same moment can't both win. An integration test fires 25 bookings for one slot at once against a real database and checks that exactly one gets through. [Constraint](drizzle/0004_m2-booking.sql) · [test](tests/integration/booking-race.test.ts) · [ADR 001](docs/adr/001-exclusion-constraint.md)

**Deposits hold the time; they don't block it.** Choosing a time with a deposit creates a 10-minute hold that counts in the same constraint, and a durable Inngest timer expires it if the customer doesn't pay. Availability ignores lapsed holds even if the timer is late. Money that arrives after the hold confirms the booking if the time is still free, and is refunded automatically if not. [Payments](src/server/payments.ts) · [tests](tests/integration/payments.test.ts) · [ADR 002](docs/adr/002-holds-with-expiry.md)

**Webhooks are verified and idempotent.** The Paystack webhook checks the HMAC-SHA512 signature against the raw body before reading it, and records each event under a unique key, so a repeated delivery does nothing. The webhook and the customer's return from checkout both end in one `settlePayment`, which asks Paystack for the amount before confirming. Running it twice, or both ways at once, settles once. [Webhook](src/app/api/webhooks/paystack/route.ts) · [settlePayment](src/server/payments.ts)

**Time zones are done in wall-clock time.** Working hours are stored as local times and turned into instants for each date with Temporal, so 09:00 stays 09:00 across a clock change and the server's own zone never matters. Availability is one pure function of hours, bookings, time off and "now", tested on its own, including London's spring and autumn changes. [time.ts](src/core/time.ts) · [availability.ts](src/core/availability.ts) · [tests](src/core/time.test.ts)

**Live updates without leaking data.** New bookings appear on an open dashboard within a second or two through Pusher, and a time someone just took disappears from other customers' screens. Events carry IDs only; the page refetches through the server, which checks permissions as usual. Each business's channel is private and only its signed-in members can join. [realtime.ts](src/server/realtime.ts) · [channel auth](src/app/api/pusher/auth/route.ts) · [ADR 004](docs/adr/004-events-carry-ids.md)

More detail on each, and on roles, emails, suspensions, the desk and the demo: **[How OpenHour works](docs/how-it-works.md)**. A shorter story of the build is in the [case study](docs/case-study.md).

## Architecture

```mermaid
flowchart LR
  customer([Customer's phone]) --> app
  owner([Owner's dashboard]) --> app
  subgraph vercel [Vercel]
    app[Next.js App Router<br/>Server Components + Server Actions]
    api[Route handlers<br/>webhooks, jobs, channel auth]
  end
  app --> db[(Postgres on Neon)]
  api --> db
  app -- checkout --> paystack[Paystack]
  paystack -- webhook --> api
  app -- events --> inngest[Inngest<br/>timers, emails, retries]
  inngest -- runs functions --> api
  app -- booking changed --> pusher[Pusher Channels]
  pusher -- IDs only --> owner
  api --> gmail[Gmail]
```

Pages read in Server Components and write through Server Actions, which validate with Zod, check permissions in one place, and call pure functions in `src/core` before writing in a transaction. Anything another service calls (Paystack, Inngest, Pusher's channel auth) is a route handler ([ADR 005](docs/adr/005-server-actions-and-route-handlers.md)). Slow or scheduled work goes to Inngest ([ADR 003](docs/adr/003-inngest.md)).

| Concern      | Choice                           | Why                                                                                  |
| ------------ | -------------------------------- | ------------------------------------------------------------------------------------ |
| Framework    | Next.js 16, React 19, TypeScript | Server Components for fast public pages; Server Actions instead of a separate API    |
| Database     | PostgreSQL on Neon, Drizzle ORM  | Exclusion constraints and range types; Drizzle stays close to SQL and is fully typed |
| Auth         | Better Auth with organizations   | Sessions in our database, with businesses, roles and invites built in                |
| Validation   | Zod                              | One schema for forms, Server Actions and webhooks                                    |
| Dates        | Temporal (polyfill)              | Correct wall-clock maths in any IANA zone                                            |
| Jobs         | Inngest                          | Durable timers, retries and cancellation with no worker to host                      |
| Live updates | Pusher Channels                  | Vercel functions can't hold WebSockets                                               |
| Payments     | Paystack (test mode)             | Local to Nigeria, with a real webhook flow                                           |
| Email        | React Email, Nodemailer, Gmail   | Reliable delivery without owning a domain                                            |
| UI           | Tailwind CSS 4, Radix primitives | Accessible dialogs and menus with the app's own visual language                      |
| Tests        | Vitest, Playwright, axe          | Pure logic, real-database integration, and end-to-end with accessibility checks      |

## Running it locally

Needs Node 22+, pnpm, and a Postgres database (a free [Neon](https://neon.tech) branch works).

```bash
pnpm install
cp .env.example .env      # fill in DATABASE_URL and BETTER_AUTH_SECRET
pnpm db:migrate
pnpm demo:reset           # optional: the four sample businesses
pnpm dev
```

Open http://localhost:3000. The other keys in [`.env.example`](.env.example) switch on payments, emails, background jobs and live updates. The design system is at `/styleguide`.

| Command                                              | What it does                                                                           |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `pnpm dev`                                           | Development server                                                                     |
| `pnpm typecheck` / `pnpm lint` / `pnpm format:check` | Static checks, as run in CI                                                            |
| `pnpm test`                                          | Unit tests                                                                             |
| `pnpm test:integration`                              | Tests against the real Postgres in `DATABASE_URL` (never production)                   |
| `pnpm test:e2e`                                      | End-to-end and accessibility tests against a production build. Run `pnpm build` first. |
| `pnpm db:generate` / `pnpm db:migrate`               | Create a migration from schema changes / apply migrations                              |
| `pnpm demo:reset`                                    | Rebuild the demo businesses                                                            |

## Testing

Every pull request runs all of these in GitHub Actions, against a fresh Postgres:

- **259 unit tests**, mostly for the pure logic in `src/core`: availability, time zones, cancellation rules, permissions, the booking state machine.
- **57 integration tests** against a real database: the booking race, payments and late payments, emails through Inngest's test engine, suspensions, and the demo.
- **38 end-to-end tests**, each run on a desktop and a phone, with axe accessibility checks on the main screens. Payments go through a local Paystack stand-in, so CI needs no keys.

The race test, from `pnpm test:integration booking-race`:

```
✓ lets exactly one of 25 simultaneous bookings for the same time through
✓ refuses a time that overlaps, including the clean-up after
✓ lets two people be booked at the same time
✓ turns a retried request into the same booking, even all at once
✓ frees a slot whose hold ran out, even before the timer fires
✓ keeps a slot whose hold is still running
✓ doesn't count cancelled bookings
✓ lets the hold timer expire an unpaid hold, once
✓ leaves a booking alone if it was paid before the timer fired
✓ keeps one customer record per email, whatever the capitals
```

## Performance

Lighthouse on the live site, mobile, December 2026:

| Page                                                         | Performance | Accessibility | Best practices |
| ------------------------------------------------------------ | ----------- | ------------- | -------------- |
| [A booking page](https://openhour-nine.vercel.app/toye-glam) | 96–100      | 100           | 100            |
| [Landing page](https://openhour-nine.vercel.app)             | 97–99       | 100           | 100            |

Public pages read from a cache that the business's own changes clear, and only the Latin font files are preloaded (63 KB).

## Trade-offs and what's next

- **Free tiers throughout.** Neon suspends an idle database, so the first request after a quiet spell is slower; Gmail limits sending to a few hundred emails a day. Both are fine for a demo and would be the first things to pay for.
- **Pusher for live updates** adds a third-party service for something a long-lived server would do itself. Every screen still works without it: it refetches when you come back to the tab.
- **One currency, one location.** Prices are in naira, and each business has one address and time zone.
- **Next:** SMS and WhatsApp reminders, recurring bookings, group classes, payouts to the business, and several locations per business.

## Layout

```
src/
  app/        routes only
  features/   feature code: actions, queries, components
  core/       pure business logic, no I/O (where most unit tests live)
  server/     database, auth, payments, jobs, email
  ui/         design-system components
drizzle/      committed SQL migrations
tests/        integration tests against Postgres
e2e/          Playwright tests
docs/         plan, how it works, ADRs, case study
```
