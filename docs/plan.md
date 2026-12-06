# OpenHour: Project Plan

Booking and payments for people who work by the hour.

A full-stack scheduling platform for independent service businesses, such as salons, barbers, tutors and physios. Customers book and pay a deposit from a link; owners run their day from a live calendar.

- **Author:** Esan Miracle
- **Date:** 5 December 2026
- **Stack:** Next.js · TypeScript · PostgreSQL

## Contents

1. [Summary](#1-summary)
2. [Product scope](#2-product-scope)
3. [Design direction](#3-design-direction)
4. [Screens and UX details](#4-screens-and-ux-details)
5. [Architecture](#5-architecture)
6. [Data model](#6-data-model)
7. [The hard problems](#7-the-hard-problems)
8. [Security, accessibility, performance](#8-security-accessibility-performance)
9. [Testing and delivery](#9-testing-and-delivery)
10. [Roadmap](#10-roadmap)
11. [Presenting it](#11-presenting-it)
12. [Risks, free-tier limits and setup](#12-risks-free-tier-limits-and-setup)

---

## 1. Summary

OpenHour lets a small service business publish a booking page, take deposits through Paystack, and manage appointments on a calendar that updates live. It is chosen to cover ground a read-heavy data app (MarketLens) doesn't.

**MarketLens already shows:** integrating external data APIs; a clean, read-heavy React UI; ASP.NET Core, EF Core, SQL Server; Azure App Service deployment and CI.

**OpenHour adds:**

- **Concurrent writes:** two people can't book the same slot, enforced by the database.
- **Payments:** Paystack, signed webhooks, idempotency, refunds.
- **Background work:** holds that expire, scheduled reminders.
- **Real-time UI:** calendar and slot picker update live.
- **Multi-tenancy and roles:** many businesses, owners and staff.
- **A second stack:** Next.js, Node, PostgreSQL, Vercel.

### At a glance

|               |                                                                                                                                           |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Users**     | Business owners and their staff (signed in); customers (guests, no account needed)                                                        |
| **Core loop** | Owner sets services and hours → shares link → customer picks a time and pays a deposit → both get emails → owner sees it appear live      |
| **Stack**     | Next.js (App Router), TypeScript, PostgreSQL on Neon, Drizzle ORM, Better Auth, Inngest, Pusher, Paystack (test mode), Nodemailer + Gmail |
| **Hosting**   | Vercel Hobby at a `*.vercel.app` address. No servers to run.                                                                              |
| **Cost**      | ₦0. No card, no custom domain.                                                                                                            |
| **Timeline**  | About 9–11 weeks part-time, in 8 milestones (section 10)                                                                                  |

> **The interview story.** Every serious design choice has a one-sentence answer. "How do you stop double-booking?" _A Postgres exclusion constraint, so it's impossible at the database level, not just checked in code._ "What if the payment webhook arrives twice?" _Each event is recorded with a unique key, so the second one is a no-op._

---

## 2. Product scope

### Users

- **Owner:** runs a salon, studio or practice. Sets services, prices, hours and policies. Wants fewer no-shows.
- **Staff:** works for the owner. Sees their own schedule, marks bookings done or no-show. Can't change prices or policies.
- **Customer:** books from a link on Instagram or WhatsApp, on a phone. Wants a time and a confirmation in under a minute, with no account.

### Core flows

1. **Onboarding (owner, under 3 minutes):** sign up → name the business and confirm time zone → accept default hours (Mon–Sat, 9–6) → add a first service → copy the booking link.
2. **Booking (customer, under 60 seconds):** open link → choose service → choose staff or "anyone" → choose a day and time → enter name, email, phone → pay deposit (or confirm, if no deposit) → confirmation screen and email.
3. **Managing a booking (customer):** a private link in the email lets them reschedule or cancel, within the business's cancellation window.
4. **Running the day (owner/staff):** Today view shows what's next; mark each booking completed or no-show; new bookings appear live. Walk-ins and phone bookings are created from the calendar under the same rules.

### Scope

| Feature                                                                                                  | Release   | Notes                                       |
| -------------------------------------------------------------------------------------------------------- | --------- | ------------------------------------------- |
| Business profile, services, staff, weekly hours, time off                                                | v1        | Per-staff hours; services assigned to staff |
| Public booking page with live availability                                                               | v1        | Mobile-first                                |
| 10-minute slot hold while paying                                                                         | v1        | Expires automatically                       |
| Paystack deposits, full or partial                                                                       | v1        | Test mode; refunds on late payment          |
| Confirmation, reminder and cancellation emails                                                           | v1        | Reminder 24h before                         |
| Dashboard: Today, Calendar (day/week by staff), Bookings, Customers                                      | v1        | Live updates                                |
| Customer reschedule/cancel via private link                                                              | v1        | Policy-aware                                |
| Roles: owner and staff, invites by email                                                                 | v1        |                                             |
| Demo mode with seeded businesses                                                                         | v1        | Essential for recruiters                    |
| Drag to reschedule; subscribable staff calendar feed; simple analytics (bookings, no-show rate, revenue) | Stretch   | After v1 is solid                           |
| SMS/WhatsApp, group classes, recurring bookings, multi-location, live payouts, native apps               | Not doing | List as "next" in the README                |

---

## 3. Design direction

**Paper and ink, not gradients and glow.** The idea is an appointment book: warm paper, dark ink, hairline rules and confident numbers. It should feel calm and specific to its job, the way a well-made tool does, not like a template.

### Avoid (why most generated UIs look generated)

- Indigo-to-purple gradients, glowing blobs, glassmorphism
- Every element in a rounded-2xl card with a soft shadow
- A centered hero, gradient headline, three feature cards
- An icon next to every label; emoji as decoration
- Default shadcn/ui exactly as installed
- Uniform padding everywhere; no rhythm or hierarchy
- Pale grey text on grey; status shown only by colour
- Copy like "Seamlessly manage your bookings ✨"

### Do (what a designer would do instead)

- One accent colour, used only for meaning: selection, confirmed, primary action
- Borders and rules for structure; shadows only on things that float (menus, dialogs)
- Two densities: an airy booking page, a compact dashboard
- Times and money in tabular numerals, set large where they matter
- A serif for a few display moments only: business name, date headings
- Icons only where they replace words; 1.5px strokes
- Realistic seed data: real-sounding businesses, prices in naira
- Plain, specific copy: "You're booked with Tola on Friday at 10:30."

### Colour tokens

| Token        | Hex                        | Use                                             |
| ------------ | -------------------------- | ----------------------------------------------- |
| Paper        | `#F7F5F0`                  | App background                                  |
| Surface      | `#FFFFFF`                  | Panels, inputs                                  |
| Ink          | `#1C1B18`                  | Primary text, primary buttons                   |
| Ink 2        | `#57544C`                  | Secondary text                                  |
| Ink 3        | `#8A867C`                  | Tertiary text, meta (check AA contrast per use) |
| Rule         | `#E2DDD2`                  | Borders, hairlines                              |
| Rule 2       | `#EDE9E1`                  | Subtle fills, disabled                          |
| Ledger green | `#1F4D3A` / tint `#E6EEE9` | Confirmed, selected, primary accent             |
| Held amber   | `#8F530A` / tint `#F6ECDD` | Held, pending (was `#A35F0C`: 4.3:1 on its tint, below AA) |
| Clay         | `#9E3B2D` / tint `#F5E3E0` | Cancelled, destructive, "now" line              |

Status is always shown with a word or line style as well as colour (held bookings use a dashed edge). Add dark mode later from the same tokens; don't design it first.

### Type

| Role    | Font            | Notes                                                  |
| ------- | --------------- | ------------------------------------------------------ |
| UI      | Instrument Sans | 13, 14, 16 px; 500 for labels, 600 for emphasis        |
| Display | Newsreader      | 28, 40 px; business names, date headings, empty states |
| Data    | JetBrains Mono  | References and codes; tabular nums for times and ₦     |

All three are free Google Fonts, loaded with `next/font`.

### Shape and motion

|             |                                                                                       |
| ----------- | ------------------------------------------------------------------------------------- |
| **Radius**  | 4px inputs and chips, 6px panels, 8px dialogs; nothing pill-shaped except status tags |
| **Spacing** | 4px base; 8/12/16/24/40; 36px dashboard rows                                          |
| **Motion**  | 150–200ms ease-out, only for state changes; respect `prefers-reduced-motion`          |
| **Icons**   | Phosphor, regular weight, sparingly                                                   |

> **Using shadcn/ui without the shadcn look.** Use it for the accessible primitives (Radix dialogs, popovers, menus), but replace its tokens on day one: our colours, radii, font and focus ring. Then restyle the components used most (button, input, select, table) before building any screen.

---

## 4. Screens and UX details

A recruiter will spend about a minute on the booking page and a minute on the dashboard. Those two get the most design time.

### Public booking page

Layout (desktop): header with business name in the display serif, address and response time, and a step indicator ("Step 2 of 3 · Pick a time"). Below, a left column listing services (name, duration, deposit, price) and a right column with a 7-day strip and time slots grouped into Morning / Afternoon. A footer bar summarises the selection ("Tue 8 Dec, 10:00–14:00 with any stylist · Times in Lagos time (WAT)") with a Continue button. On phones the columns become three steps.

- **Day strip:** each day has a thin bar showing how busy it is, so customers can see quiet days at a glance. Closed days are greyed out.
- **Fast first paint:** the page is server-rendered with the next 7 days of availability included, so times appear without a loading spinner.
- **Losing a slot:** if a time is taken while the customer is choosing, it greys out live. If they submit just after, they see _"Someone just booked 10:00. The nearest free times are 10:30 and 13:00"_ with those times as buttons, not an error page.
- **Hold countdown:** while paying, a quiet line shows _"We're holding 10:00 for you for 8:41."_ No flashing timer.
- **Time zones:** times are always shown in the business's zone, with a note if the customer's device is in a different one.
- **Details form:** three fields, correct mobile keyboards (`type="email"`, `inputmode="tel"`), autofill hints, and errors that say how to fix the problem.
- **Confirmation:** a summary they could screenshot, an add-to-calendar button, and the manage link.

### Dashboard, Today view

Layout: a narrow dark left rail (business name; nav: Today `T`, Calendar `C`, Bookings `B`, Customers, Services, Staff and hours, Settings). Main area: the date as a serif heading, with stats on the right ("11 booked · 1 held · ₦212,500 expected"). Below, staff as columns with hairline hour rules like a paper diary and a clay-coloured "now" line. Confirmed bookings have a solid green left edge; held ones have a dashed amber edge and a countdown; a just-arrived booking gets a brief outline.

- **Keyboard first:** `T` today, `C` calendar, `J`/`K` next and previous day, `N` new booking, `/` search, `?` shortcut list. Shown next to nav items.
- **Live, but calm:** new bookings appear with a two-second outline and a single toast. No sounds, no badge counters that never clear.
- **Feels instant:** marking a booking completed or no-show updates the screen immediately and quietly rolls back with a message if the server rejects it.
- **Loading:** skeletons with the same shape as the real content, so nothing jumps when data loads.
- **Empty states:** one sentence and one action, e.g. _"No bookings yet. Share your link to get the first one"_ with a copy button.
- **Destructive actions:** cancelling a booking asks for a reason and shows whether the deposit will be refunded _before_ confirming.
- **Settings in plain language:** _"Customers can cancel for free up to 24 hours before"_ instead of a field called `cancellation_window`.

### Full screen list

| Area       | Screens                                                                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Public     | Landing (short, shows a live demo booking page), Booking flow, Confirmation, Manage booking (reschedule/cancel)                            |
| Auth       | Sign up, Sign in, Accept invite, Reset password                                                                                            |
| Onboarding | Business details → Hours → First service → Share link (one page per step, progress shown)                                                  |
| Dashboard  | Today, Calendar (day/week, filter by staff), Bookings (table with filters), Booking detail (side panel with history), Customers and detail |
| Setup      | Services, Staff and hours (weekly grid + time off), Team and invites, Policies (deposits, cancellation, notice, how far ahead)             |

---

## 5. Architecture

**One Next.js app, four hosted services.** A single deployable on Vercel. Anything that needs a long-lived connection or a timer is handed to a hosted service, so there are no servers to manage.

```
Customer (phone) ──►┐                         ┌──► Neon Postgres (source of truth)
                    │   Vercel: Next.js app    │
Owner / staff ─────►│   - Server Components    ├◄─► Paystack (payments, webhooks)
                    │   - Server Actions       │
                    │   - Route handlers:      ├◄─► Inngest (timers, jobs, retries) ──► Gmail SMTP
                    │     /api/webhooks/paystack
                    │     /api/inngest         ├──► Pusher (live updates)
                    │     /api/pusher/auth     │        │
                    │   - Domain core (pure TS)│        │
                    └──────────────────────────┘        │
        ▲  ▲                                            │
        └──┴──────────── live events ───────────────────┘
```

Paystack and Inngest both call back into the app through route handlers.

### Stack and why

| Concern      | Choice                             | Why this over the alternatives                                                                  |
| ------------ | ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| Framework    | Next.js, App Router                | Server Components for fast public pages; Server Actions remove a separate API for the dashboard |
| Database     | PostgreSQL on Neon                 | Exclusion constraints and range types solve double-booking properly; free, no card              |
| ORM          | Drizzle                            | SQL-shaped and fully typed; easy to drop to raw SQL for constraints and range queries           |
| Validation   | Zod                                | One schema shared by forms, server actions and webhooks                                         |
| Auth         | Better Auth + organization plugin  | Email/password and Google sign-in, sessions in our database, built-in orgs, roles and invites   |
| Jobs         | Inngest                            | Durable timers ("wake me at 10:00 tomorrow"), retries and cancellation with no worker to host   |
| Live updates | Pusher Channels                    | Vercel functions can't hold WebSockets; Pusher's free plan covers a demo                        |
| Payments     | Paystack (test mode)               | Local to Nigeria, real webhook flow, free to use in test mode                                   |
| Email        | Nodemailer + Gmail App Password    | Reliable delivery without owning a domain                                                       |
| Client data  | TanStack Query                     | Only for live screens (calendar, slot picker): caching, refetch on events, optimistic updates   |
| Forms        | React Hook Form + Zod              | Same schema client and server                                                                   |
| Dates        | Temporal (polyfill) or date-fns-tz | Correct time-zone maths; never rely on the server's local time                                  |
| UI           | Tailwind CSS + restyled shadcn/ui  | Accessible primitives with our own visual language                                              |

### Code layout

Organise by feature, keep framework code thin, and put the rules of the business in plain TypeScript with no Next.js imports. That core is where tests concentrate.

```
openhour/
├─ src/
│  ├─ app/                       # routes only: thin, compose features
│  │  ├─ (public)/[business]/    # booking page, manage booking
│  │  ├─ (dashboard)/            # today, calendar, bookings, settings
│  │  └─ api/                    # webhooks/paystack, inngest, pusher/auth
│  ├─ features/
│  │  ├─ booking/                # actions.ts, queries.ts, components/, schema.ts
│  │  ├─ availability/
│  │  ├─ payments/
│  │  ├─ services/  staff/  customers/  settings/
│  ├─ core/                      # pure domain logic, no I/O
│  │  ├─ availability.ts         # slot computation
│  │  ├─ booking-state.ts        # allowed status transitions
│  │  ├─ policy.ts               # cancellation and refund rules
│  │  └─ money.ts  time.ts
│  ├─ server/
│  │  ├─ db/                     # drizzle schema, client, migrations
│  │  ├─ auth.ts  authz.ts       # session + "can this user do X in this business"
│  │  ├─ jobs/                   # inngest functions
│  │  ├─ realtime.ts  email/  paystack.ts
│  ├─ ui/                        # design-system components and tokens
│  └─ lib/
├─ tests/  e2e/                  # vitest integration, playwright
└─ docs/adr/                     # architecture decision records
```

### Conventions

- **Reads** happen in Server Components through `features/*/queries.ts`. **Writes** go through Server Actions, which validate with Zod, check permissions, call the core, then write to the database in a transaction.
- Server Actions return a typed result (`{ ok: true, data } | { ok: false, error }`) instead of throwing, so the UI can show field errors and "slot taken" cases properly.
- Side effects (emails, live events, timers) are emitted as Inngest events _after_ the transaction commits, never inside it.
- Every query that touches business data goes through a helper that requires a `businessId` from the user's session, so it can't run without one.
- Money is stored as whole kobo (integers); time is stored as `timestamptz` in UTC.

---

## 6. Data model

Every business-owned table carries `business_id`. Auth tables (user, session, account, organization, member, invitation) come from Better Auth and aren't listed here.

| Table               | Key columns                                                                                                                                                                             | Constraints and notes                                                  |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `business`          | id, slug, name, timezone (IANA), currency, about, address, slot_interval_min, min_notice_min, max_advance_days, cancel_window_hours, deposit_policy                                     | unique(slug). Maps 1:1 to a Better Auth organization                   |
| `staff`             | id, business_id, user_id?, display_name, colour, active                                                                                                                                 | user_id is null for staff who don't sign in                            |
| `service`           | id, business_id, name, duration_min, price_kobo, deposit_kobo, buffer_before_min, buffer_after_min, active, position                                                                    | check(deposit ≤ price), check(duration > 0)                            |
| `staff_service`     | staff_id, service_id                                                                                                                                                                    | pk(staff_id, service_id)                                               |
| `availability_rule` | id, staff_id, weekday, start_min, end_min, effective_from, effective_to?                                                                                                                | Wall-clock minutes in business time, e.g. 540–1080 = 09:00–18:00       |
| `time_off`          | id, staff_id, period tstzrange, reason                                                                                                                                                  | Holidays, breaks, sick days                                            |
| `customer`          | id, business_id, name, email, phone                                                                                                                                                     | unique(business_id, lower(email))                                      |
| `booking`           | id, business_id, staff_id, service_id, customer_id, starts_at, ends_at, blocked tstzrange, status, hold_expires_at, price_kobo, deposit_kobo, manage_token_hash, idempotency_key, notes | **Exclusion constraint** (below). unique(business_id, idempotency_key) |
| `booking_event`     | id, booking_id, type, from_status, to_status, actor_type, actor_id, data jsonb, at                                                                                                      | Append-only history; powers the booking detail timeline                |
| `payment`           | id, booking_id, reference, amount_kobo, status, provider_data jsonb, paid_at                                                                                                            | unique(reference)                                                      |
| `webhook_event`     | id, provider, event_key, received_at, processed_at                                                                                                                                      | unique(provider, event_key), so duplicate deliveries are ignored       |

### The constraint that makes double-booking impossible

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE booking ADD CONSTRAINT booking_no_overlap
  EXCLUDE USING gist (
    staff_id WITH =,
    blocked  WITH &&                 -- ranges overlap
  ) WHERE (status IN ('held', 'confirmed'));

-- blocked = [starts_at - buffer_before, ends_at + buffer_after)
-- a violation raises SQLSTATE 23P01, mapped to a SlotTaken result
```

### Indexes

- `booking (business_id, starts_at)` for the calendar and bookings list
- `booking (staff_id, starts_at)` for availability; the gist index from the constraint also serves overlap queries
- `booking (status, hold_expires_at)` for clearing expired holds

---

## 7. The hard problems

These five are what make this a mid-level or senior project rather than a CRUD app. Write an ADR for each (section 11).

### 7.1 Double-booking and race conditions

Checking "is this slot free?" in code and then inserting is a race: two requests can both see the slot as free. Instead, the database enforces it with the exclusion constraint. The booking action just tries to insert; if Postgres raises `23P01`, the action returns `SlotTaken` along with the nearest free alternatives.

- **Double-clicks and retries:** the client sends an idempotency key with each booking attempt. A repeat with the same key returns the original booking instead of creating a second one.
- **Proving it:** an integration test fires 25 bookings for the same slot in parallel against a real Postgres and asserts exactly one succeeds. Put this test in the README.

### 7.2 Holds and their expiry

Booking states:

```
held ──(paid / no deposit)──► confirmed ──► completed
  │                               ├───────► no_show
  └──(timer fires)──► expired     └───────► cancelled (by customer or business)
```

Transitions live in one pure function (`core/booking-state.ts`); anything not drawn here is rejected. Every transition writes a `booking_event` row. A reschedule keeps the booking confirmed and moves its time.

When a customer picks a time that needs a deposit, the booking is created as `held` with `hold_expires_at = now + 10 min`. Because held bookings count in the exclusion constraint, nobody else can take the slot while they pay.

```ts
// server/jobs/expire-hold.ts
inngest.createFunction(
  {
    id: "expire-hold",
    cancelOn: [{ event: "booking/confirmed", match: "data.bookingId" }],
  },
  { event: "booking/held" },
  async ({ event, step }) => {
    await step.sleepUntil("wait-for-hold", event.data.holdExpiresAt);
    await step.run("expire", () => expireHoldIfStillHeld(event.data.bookingId));
  },
);
```

> **Edge case worth explaining.** If Inngest is a few seconds late, an expired hold could still block a slot. So the booking action also clears that staff member's expired holds inside the same transaction, just before inserting. The timer keeps things tidy; the transaction keeps them correct.

### 7.3 Time zones and availability

Opening hours are wall-clock times in the business's time zone ("Mondays 09:00–18:00 in Africa/Lagos"). Bookings are instants in UTC. Availability is computed by a pure function:

1. Expand the staff member's weekly rules into intervals for each day in the requested range, in the business time zone, then convert to UTC.
2. Subtract time off and existing held/confirmed bookings, including each booking's buffers.
3. Remove anything sooner than `min_notice` or further away than `max_advance_days`.
4. Walk each free interval in `slot_interval` steps; keep start times where the service plus its buffers fits.
5. For "anyone", merge results across staff who offer the service, remembering which staff member to assign.

Lagos has no daylight saving, but the code shouldn't assume that. Unit tests run the same scenarios in `Europe/London` across a clock change, so a 09:00 opening stays 09:00 local time on both sides.

### 7.4 Payments

1. The server creates the held booking, then initializes a Paystack transaction with the amount in kobo and a reference stored in `payment`.
2. The customer pays in Paystack's checkout popup.
3. Paystack calls `/api/webhooks/paystack`. The handler checks the `x-paystack-signature` header (HMAC-SHA512 of the raw body with the secret key) and rejects anything unsigned.
4. It records the event in `webhook_event`. If that key already exists, it returns 200 and stops; this makes duplicate deliveries harmless.
5. It confirms the amount and currency with Paystack's verify endpoint, then moves the booking from `held` to `confirmed` in one transaction.
6. The redirect back to the site never confirms anything by itself; it only shows "Confirming your payment…" until the webhook's result arrives live.

> **The race most portfolios miss.** A customer pays at 9 minutes 59 seconds, and the webhook arrives after the hold expired. If the slot is still free, re-hold it and confirm. If someone else has taken it, refund automatically through Paystack's refund API and email an apology with the nearest free times. Test both paths.

### 7.5 Live updates without leaking data

- **Dashboard:** a private channel per business, `private-business-{id}`. `/api/pusher/auth` only lets in signed-in members of that business.
- **Booking page:** a public channel per business that only carries "availability changed for 8 Dec". No names, no booking details.
- Events carry IDs, not data. The client responds by refetching through TanStack Query, so permissions are always checked by the server and a missed event can't leave stale data on screen for long.
- Events are published from Inngest after the database transaction commits, so the UI never sees a booking that then rolls back.

### Notifications

A `booking/confirmed` event starts one Inngest function: send the confirmation email, sleep until 24 hours before the appointment, send the reminder. `cancelOn` stops it when the booking is cancelled or rescheduled; a reschedule starts a fresh run. Each step retries automatically if Gmail fails.

---

## 8. Security, accessibility, performance

### Security and multi-tenancy

- **Authorization in every action:** each Server Action calls `requireMember(businessId, role)` before doing anything. Staff can only change their own bookings; only owners can change prices, policies and team.
- **No cross-business access:** queries take `businessId` from the session, never from the request body. Integration tests try to read and change another business's data and must fail. Postgres row-level security is a stretch goal.
- **Manage links:** long random tokens; only a SHA-256 hash is stored. Invalidated when the booking ends or is cancelled.
- **Webhooks:** signature checked against the raw body before parsing; unsigned requests get a 401.
- **Abuse:** rate-limit booking attempts per IP and per email (a small Postgres-backed counter, no extra service). Honeypot field on the public form.
- **Input:** Zod on every boundary; no raw SQL built from strings.
- **Secrets:** only in Vercel environment variables; a `.env.example` lists their names. Security headers set in `next.config`.
- **Privacy:** customer data stays scoped to the business it belongs to; nothing personal goes into public channels or logs.

### Accessibility (WCAG 2.2 AA)

- Time slots are a real radio group: arrow keys move, Enter selects
- Visible focus ring on everything (2px Ink, offset)
- Live regions announce "10:00 is no longer available" and hold countdowns at sensible intervals, not every second
- Calendar has a list alternative; drag-to-reschedule has a menu alternative
- Colour is never the only signal for status
- Touch targets at least 44px on the booking page
- Automated axe checks in Playwright, plus a manual pass with a screen reader

### Performance targets

- Booking page: LCP under 2s on a mid-range phone over 4G
- Availability for 7 days computed in under 150ms on the server
- Booking page JavaScript kept small: Server Components by default, client components only for the picker and form
- Fonts through `next/font`, no layout shift
- Neon's pooled connection string for serverless functions
- Lighthouse 95+ on the booking page, shown in the README

### Observability

Structured JSON logs with a request ID and business ID on every line, readable in Vercel's log view. Inngest's dashboard shows every job run and retry. Sentry's free developer plan can be added for error tracking if it doesn't ask for a card at signup; it's optional.

---

## 9. Testing and delivery

| Layer         | Tool                             | What it covers                                                                                                                                                                         |
| ------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit          | Vitest                           | Availability engine (many cases, including DST and buffers), booking state machine, cancellation and refund policy, money formatting. Fast, no database.                               |
| Integration   | Vitest + Testcontainers Postgres | Server Actions against a real database: the 25-parallel-bookings test, idempotency keys, expired-hold clearing, webhook duplicates, cross-business access attempts.                    |
| End-to-end    | Playwright                       | Customer books and pays (Paystack mocked at the network boundary); owner sees it live; customer reschedules; cancellation within and outside the window. Desktop and mobile viewports. |
| Accessibility | @axe-core/playwright             | Runs on every E2E page; any violation fails the build.                                                                                                                                 |
| Manual        | Paystack test cards              | Successful, declined and abandoned payments on the deployed preview.                                                                                                                   |

### CI/CD

- **GitHub Actions on every pull request:** typecheck, lint, unit and integration tests (Docker is available on GitHub's runners, free for public repos), build, then Playwright against a production build.
- **Vercel** builds a preview URL for every pull request and deploys `main` to production.
- **Migrations** are Drizzle SQL files committed to the repo and applied by a CI step before the production deploy. Never use `drizzle-kit push` in production.
- Use pull requests and conventional commits even when working alone. Reviewers read commit history.

### Environments

| Env        | App                   | Database                                 | Payments and webhooks                                                                   |
| ---------- | --------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------- |
| Local      | localhost             | Postgres in Docker, or a Neon dev branch | Paystack test keys; webhooks through a free Cloudflare quick tunnel; Inngest dev server |
| Preview    | Vercel preview URL    | Neon branch                              | Test keys                                                                               |
| Production | `openhour.vercel.app` | Neon main                                | Test keys (it's a demo); webhook URL set in the Paystack dashboard                      |

---

## 10. Roadmap

Estimates assume part-time work. Each milestone ends deployed and working.

### M0 · Foundations (week 1)

- Repo, Next.js, TypeScript strict, ESLint, Prettier, Vitest, Playwright
- Neon + Drizzle with the first migration; Better Auth with sign up and sign in
- Design tokens, fonts, and the restyled base components (button, input, select, dialog, table)
- CI pipeline and Vercel deploy

**Done when:** you can sign up on the live URL, and CI is green.

### M1 · Business setup (weeks 2–3)

- Onboarding flow; services; staff; weekly hours grid; time off; policies
- Roles, permissions helper, team invites

**Done when:** a new owner gets from sign-up to a configured business in under 3 minutes.

### M2 · Availability engine and booking page (weeks 3–4)

- `core/availability.ts` with thorough unit tests, written before the UI
- Public booking page and flow, free services only; confirmation screen

**Done when:** a customer can book a free consultation on a phone, and availability tests cover DST and buffers.

### M3 · Concurrency, holds and payments (weeks 5–6)

- Exclusion constraint, idempotency keys, `SlotTaken` UX with alternatives
- Held status, Inngest hold expiry, Paystack initialize, webhook, verify, refund

**Done when:** the 25-parallel-bookings test passes, and the late-payment refund path is tested.

### M4 · Notifications (week 6)

- Email templates (React Email, sent through Nodemailer); confirmation, reminder, cancellation, invite
- Reminder schedule with cancellation; add-to-calendar file

**Done when:** a booking produces a confirmation now and a reminder at the right time, and cancelling stops the reminder.

### M5 · Dashboard and live updates (weeks 7–8)

- Today, Calendar (day/week by staff), Bookings table, booking detail with history, Customers
- Pusher channels and auth; live slot picker; keyboard shortcuts

**Done when:** a booking made on a phone appears on the owner's open calendar within a second or two.

### M6 · Self-service changes (week 9)

- Manage link; reschedule and cancel with policy and refund rules; walk-in bookings from the calendar

**Done when:** E2E tests cover cancel inside and outside the window, and reschedule.

### M7 · Polish and presentation (weeks 10–11)

- Demo mode and seed data; nightly demo reset
- Accessibility and performance passes; empty, loading and error states everywhere
- README, ADRs, screenshots, short screen recording, case study

**Done when:** a stranger can open the link, try both sides of the app in two minutes, and understand the hard parts from the README.

> **First step.** Start M0: create the repo, set up Next.js with the tooling, connect Neon and Drizzle, and restyle the base components before building any screen. The design system is cheapest to get right before there's UI built on top of it.

---

## 11. Presenting it

### Demo mode

- The landing page has two buttons: **"Book as a customer"** (opens a seeded business's booking page) and **"Open the owner dashboard"** (signs into a demo owner account, no sign-up).
- Seed three realistic businesses (a hair studio, a barber, a physio clinic) with Nigerian names, naira prices and a few weeks of past and future bookings so the dashboard looks lived-in.
- Show the Paystack test card on the payment step in demo mode only.
- Demo emails go to a shared inbox you control; a banner says so, so nobody's real address is spammed.
- An Inngest cron job resets demo data every night.

### README structure

1. One-line pitch, live link, demo buttons, a screenshot or GIF of booking on a phone and appearing live on the dashboard
2. Features, briefly
3. **Engineering highlights:** double-booking prevention, holds and late payments, time zones, idempotent webhooks, safe live updates. Each gets 3–4 sentences and a link to the code and its test.
4. Architecture diagram and stack table
5. Running it locally (one command after filling `.env`)
6. Testing, including the concurrency test and its output
7. Trade-offs and what you'd do next

### Architecture decision records

Short markdown files in `docs/adr/`: context, decision, alternatives, consequences. Five to start with:

- **001** Postgres exclusion constraint instead of application-level locking
- **002** Holds with expiry instead of charging before reserving
- **003** Inngest instead of a self-hosted queue
- **004** Events carry IDs, clients refetch
- **005** Server Actions for internal writes, route handlers for external callers

### Case study

A one-page write-up for a portfolio site or LinkedIn: the problem, two or three design screens with notes on choices, the hardest bug and how it was found, and what was learned. Real numbers help: test counts, Lighthouse scores, availability timing.

---

## 12. Risks, free-tier limits and setup

| Risk                               | Impact                             | Mitigation                                                                                                     |
| ---------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Scope creep                        | Nothing finished                   | Ship M0–M3 before any stretch items; the scope table is the contract                                           |
| Neon idle suspend                  | First request after idle is slower | Expected on the free tier; skeletons cover it; mention it in the README                                        |
| Pusher free-plan limits            | Live updates stop at high use      | A demo won't reach them; app still works by refetching on focus                                                |
| Gmail sending limits               | Emails fail past roughly 500 a day | Demo emails go to one inbox; Inngest retries; failures logged                                                  |
| Paystack webhooks locally          | Can't test payments on localhost   | Cloudflare quick tunnel (free, no account) or test on Vercel previews                                          |
| Vercel function time limits        | Long work cut off                  | Nothing long runs in a request; slow work goes to Inngest steps                                                |
| A service starts asking for a card | Blocks setup                       | Each service sits behind a small module (`email/`, `realtime.ts`, `paystack.ts`), so swapping one is contained |
| Time-zone bugs                     | Wrong slots shown                  | Pure availability function with DST tests; never use the server's local time                                   |

### Accounts (all free, no card, no custom domain)

- GitHub repository (public)
- Vercel Hobby, connected to the repo
- Neon project, with the `btree_gist` extension enabled
- Inngest app, connected through the Vercel integration
- Pusher Channels app (sandbox plan)
- Paystack account in test mode
- A new Gmail account with 2-step verification and an App Password
- Google OAuth client for Google sign-in (optional)

### Environment variables

```
DATABASE_URL
BETTER_AUTH_SECRET
BETTER_AUTH_URL
PAYSTACK_SECRET_KEY
NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY
INNGEST_EVENT_KEY
INNGEST_SIGNING_KEY
PUSHER_APP_ID
PUSHER_SECRET
NEXT_PUBLIC_PUSHER_KEY
NEXT_PUBLIC_PUSHER_CLUSTER
GMAIL_USER
GMAIL_APP_PASSWORD
DEMO_MODE
```
