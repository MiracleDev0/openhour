# OpenHour

Booking and payments for people who work by the hour. Customers book and pay a deposit from a link; owners run their day from a live calendar.

Built with Next.js, TypeScript and PostgreSQL. The full plan is in [docs/plan.md](docs/plan.md).

> Work in progress: milestone M5 (dashboard and live updates). A proper README with a live demo comes in M7.

## Running it locally

Needs Node 22+, pnpm, and a Postgres database (a free [Neon](https://neon.tech) branch works).

```bash
pnpm install
cp .env.example .env      # fill in DATABASE_URL and BETTER_AUTH_SECRET
pnpm db:migrate
pnpm dev
```

Open http://localhost:3000. The design system is at `/styleguide`.

## Scripts

| Command                                              | What it does                                                                                              |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                           | Development server                                                                                        |
| `pnpm typecheck` / `pnpm lint` / `pnpm format:check` | Static checks, as run in CI                                                                               |
| `pnpm test`                                          | Unit tests (Vitest)                                                                                       |
| `pnpm test:integration`                              | Database tests: the double-booking race and payments below. Uses `DATABASE_URL` (never production).       |
| `pnpm test:e2e`                                      | End-to-end and accessibility tests (Playwright + axe) against a production build. Run `pnpm build` first. |
| `pnpm db:generate`                                   | Create a SQL migration from schema changes in `src/server/db/schema`                                      |
| `pnpm db:migrate`                                    | Apply committed migrations. Production deploys run this before building.                                  |
| `pnpm demo:reset`                                    | Rebuild the demo businesses (below) in the database in `DATABASE_URL`                                     |

## No double bookings

Two customers can pick the same time at the same moment. Rather than checking first and hoping, Postgres enforces it: an exclusion constraint refuses any two held or confirmed bookings for one person whose time overlaps, set-up and clean-up included.

```sql
ALTER TABLE booking ADD CONSTRAINT booking_no_overlap
  EXCLUDE USING gist (staff_id WITH =, blocked WITH &&)
  WHERE (status IN ('held', 'confirmed'));
```

[`tests/integration/booking-race.test.ts`](tests/integration/booking-race.test.ts) fires 25 bookings for the same slot at once against a real database and checks that exactly one succeeds. It runs on every pull request.

## Deposits that can't go wrong

A service with a deposit holds the chosen time for 10 minutes while the customer pays on Paystack. Held bookings count in the constraint above, so nobody else can take the time meanwhile.

- **Webhook:** `/api/webhooks/paystack` checks the HMAC-SHA512 signature against the raw body before reading anything, and records each event under a unique key, so a repeated delivery does nothing.
- **Trust Paystack, not the browser:** the webhook and the customer's return from checkout both end in one function, [`settlePayment`](src/server/payments.ts), which asks Paystack's verify endpoint for the amount and currency before confirming. Running it twice, or both ways at once, settles once.
- **Hold timer:** an [Inngest](https://www.inngest.com) function sleeps until the hold runs out, then expires the booking if it wasn't paid; paying cancels the wait. If the timer is late, nothing is blocked meanwhile: availability ignores lapsed holds, and the next booking clears them in its own transaction. Run `pnpm jobs:dev` beside `pnpm dev` (with `INNGEST_DEV=1`) to see it locally.
- **Late payments:** if the money arrives after the hold ran out, the booking is confirmed if the time is still free. If someone else has taken it, the deposit is refunded automatically.

[`tests/integration/payments.test.ts`](tests/integration/payments.test.ts) covers each of these against a real database. The end-to-end tests pay through a local Paystack stand-in ([`e2e/paystack-stand-in.mjs`](e2e/paystack-stand-in.mjs)), so CI never needs real keys.

## Emails

Confirmation, reminder, cancellation and staff invite emails are written with React Email and sent through Gmail (an App Password in `GMAIL_USER` / `GMAIL_APP_PASSWORD`). Each is an Inngest function, so a Gmail hiccup is retried rather than lost.

Inngest only runs functions it has been told about. The `Sync Inngest` workflow runs on every push to `main`. It waits until `/api/version` reports that commit live on Vercel, then asks Inngest to read the function list again. Vercel doesn't report deployments to GitHub here, so the workflow can't wait on a deployment event. Local test runs set `NO_BACKGROUND_JOBS`, so test bookings never reach the real Inngest.

- A confirmed booking starts one run: send the confirmation (with an add-to-calendar file), sleep until 24 hours before the appointment, send the reminder. Cancelling the booking cancels the run.
- Every send re-reads the booking first, so a cancelled or moved booking never gets a stale reminder, even if the cancellation and the timer cross.
- A cancellation sends a calendar file with the same event ID, so calendars remove the appointment.
- When the business cancels (not the customer), the email says sorry, gives the reason, and offers the three nearest free times for the same service as one-tap links to book them, with the same person when they're free.
- The team hears about every new booking, whether it came in online (with or without a deposit) or was added at the desk. So do bookings handed over from someone who is suspended or has left, and every move or cancellation of a confirmed booking. A move says the old time; a cancellation says who cancelled and why.
  - The staff member it's with gets an email, if they sign in.
  - The owner gets a copy that names the staff member.
  - Both emails include the customer's contact details and an "Open in OpenHour" button that opens the booking in the dashboard, through sign-in if needed.
  - Whoever made the booking or the change isn't emailed about it, and an owner who is also the staff member gets one email, not two.
  - The owner can turn off their copies in Settings ("Emails to you"). Bookings with the owner themselves still reach them. [`src/core/team-recipients.ts`](src/core/team-recipients.ts) has the rule.

[`tests/integration/notifications.test.ts`](tests/integration/notifications.test.ts) runs the functions with Inngest's test engine against a real database and a fake inbox. Without Gmail configured, emails are skipped and logged.

## Running the day

The dashboard's Today view is a paper-diary day: a column per staff member, a line at the current time, and held bookings drawn with a dashed amber edge. Calendar shows one person's week the same way. Bookings is a searchable table (upcoming, past, cancelled with who cancelled and why), and Customers counts each person's visits, no-shows and cancellations. Keyboard: `T` today, `C` calendar, `B` bookings, `J`/`K` next and previous day or week, `/` search, `?` the list.

- Opening a booking shows its details and full history (booked, paid, emails, cancelled, refunded), in a panel that the URL opens, so Back closes it.
- Marking a booking completed or a no-show updates at once and rolls back with a reason if the server refuses (for example, before the appointment has started). Staff can mark only their own bookings.
- Cancelling asks for a reason and says before anything changes whether the deposit will be refunded. A cancellation by the business (owner or manager) refunds a paid deposit in full: it's tried straight away, and an Inngest job retries if Paystack was down.

### Owner, manager and staff

Three roles, set in one place: [`src/core/permissions.ts`](src/core/permissions.ts). Every page and Server Action asks it (`requirePermission`, `requirePermissionPage`) instead of checking roles itself, and a table-driven test pins the rules.

- **Owner:** everything.
- **Manager:** runs the day for everyone: all bookings and customers, adding, cancelling and marking any booking, the team's hours and time off, adding and inviting staff. Never services and prices, business settings, the booking link, deposits, or who is a manager, and never the owner's or another manager's profile.
  - A manager can't change their own hours or days off either; those are the owner's call.
  - A manager can't undo the owner's decisions: lifting a suspension the owner made, or removing time off the owner added. Each suspension and time-off entry records the role that made it, and `canOverrule` checks it.
- **Staff:** their own day.

Whether someone takes bookings is separate from their role, so an owner or a manager can be bookable too. A manager is Better Auth's `admin` member role, so no schema change; invites always join as staff and the owner promotes them. Roles are read on every request, so a change applies at once.

### Suspending someone

The owner can suspend a manager or staff member, and a manager can suspend staff. No one can suspend the owner or themselves. A suspension runs from a day to a last day, or until it's lifted, with a private note.

- **Not bookable.** Availability treats the period like time off. If the suspension has no end and has already started, the person is also taken off the booking page.
- **Can't sign in.** Every page and Server Action goes through `requireBusiness`, which sends them to `/paused` instead. Live updates refuse them too.
- **Their bookings.** A review page lists each booking in the period and what will happen to it before anything changes. On confirm, each booking moves to a colleague who does the service and is free at exactly that time ([`src/features/team/cover.ts`](src/features/team/cover.ts)).
  - The plan is worked out again at that moment, and the exclusion constraint still decides each move.
  - A moved customer gets an "Updated" email with the new person and a calendar update.
  - Anything that can't move is cancelled with the apology email, which offers the nearest free times and refunds any deposit.

### Removing someone who has left

Removing someone follows the same rule as suspending: managers and staff, never the owner or yourself. It archives the person rather than deleting them, so past bookings, history and reports still show who did the work.

- **What changes.** `staff.left_at` is set, the person stops taking bookings, and their sign-in and any waiting invite end. They move to a Former staff list.
- **Their bookings.** Upcoming bookings go through the same review and the same move-or-cancel step as a suspension.
- **Deleting outright** is only offered for someone no one has ever booked, such as a profile added by mistake. The booking foreign key (`on delete restrict`) enforces this in the database too.

**Time off** uses the same step. If the days you pick cover existing bookings, the first submit saves nothing and lists what will happen to each booking. Submitting the same days again adds the time off and moves or cancels them.

### Customers change their own bookings

The link in every email is the customer's own page for the booking. Before the business's free-cancellation window (24 hours by default, set in plain words in Settings) they can move it to another free time with the same person, or cancel it and get a paid deposit back in full. Inside the window they can still cancel, but the deposit is kept, and the page says so before they confirm. The rules live in one pure function ([`src/core/cancellation.ts`](src/core/cancellation.ts)) and are checked again on the server with the server's clock.

A move updates the same booking row, so the exclusion constraint decides whether the new time is free, as it does for a new booking. The customer gets a "Moved" email whose calendar file updates the existing entry, and the old reminder stands down because every send checks the time is still the one it was planned for.

### Walk-ins and phone bookings

**New booking** (or <kbd>N</kbd>) adds a booking for someone at the counter or on the phone: service, person, day, a free time, then their name and phone. It goes through the same `bookSlot` and exclusion constraint as an online booking, so it can't clash with one, and it offers only times inside working hours. Two things differ: there's no notice period, and the slot that has just started still counts, so a 10:00 slot can be given to someone who walks in at 10:05. There's no deposit, and email is optional: with one they get the usual emails and private link; without one, nothing is sent. Without an email, the same name and phone number count as the same customer. Staff can add bookings for themselves; the owner, for anyone. The history records who added it and whether it was a walk-in or a call.

### Changing the booking link

The link (`/gracey`) comes from the business name at sign-up and doesn't follow later renames, so links already shared keep working. The owner can change it in Settings. The old link is kept in `previous_slug`: opening it, or any page under it (a booking page, a time chosen in an email), is a permanent redirect to the same page on the new link, query string included. No other business can take an old link, at sign-up or in Settings, so old flyers can't be hijacked. The lookup only runs when a link isn't found, so normal pages pay nothing for it.

### Live, without leaking

New and changed bookings show up on an open dashboard within a second or two, and a time someone just took disappears from other customers' pages while they're choosing. It runs on [Pusher Channels](https://pusher.com/channels), because Vercel functions can't hold WebSockets ([`src/server/realtime.ts`](src/server/realtime.ts)).

- Events carry IDs and dates only, never names. The page refetches through the server, which checks permissions as usual, so a missed event just means the screen catches up when you next look (the dashboard also refetches when you come back to the tab).
- Each business's dashboard has a private channel. [`/api/pusher/auth`](src/app/api/pusher/auth/route.ts) only lets in signed-in members of that business, using the business from their session, not from the request.
- The booking page listens on a public channel that only ever says "these dates changed".
- Events are sent after the database commits, so a screen never shows a booking that then rolls back.

## The demo

The landing page has four sample businesses to try without signing up: Toye Glam (makeup), Grace Line (fashion design and fittings), Edge & Fade (barbers) and Restore Physio. Each has an owner, a manager and three staff, a week of hours with a day off here and there, and three weeks of past bookings and two weeks ahead, so the dashboard looks like a real one ([`src/features/demo`](src/features/demo)).

- **Book as a customer** opens the business's booking page. Deposits go through Paystack's test card (shown on the page), and payment is refused for a demo business unless the server has a test key.
- **Open the dashboard** signs the visitor in as the sample owner. The accounts are on `example.com`, with a password derived from the server secret, so no one can sign in to them any other way. Settings, invites and roles are locked; bookings can be added, moved and cancelled freely.
- Visitors get real emails at the address they give, labelled as a demo: at most 5 a day to one address, 7 a day from one visitor (by hashed IP address) and 100 a day across the demo ([`src/core/demo-caps.ts`](src/core/demo-caps.ts)). Past the caps, the booking still goes through and the confirmation page says no email was sent. Reminders and team emails are never sent for the demo.
- Everything is wiped and rebuilt at 3am Lagos time by an Inngest job, in one transaction, so a visitor never sees it half-built. Send a `demo/reset` event to rebuild it sooner.

## Layout

```
src/
  app/        routes only
  features/   feature code: actions, schemas, components
  core/       pure business logic, no I/O (where most unit tests live)
  server/     database, auth, sessions
  ui/         design-system components and tokens
drizzle/      committed SQL migrations
e2e/          Playwright tests
```
