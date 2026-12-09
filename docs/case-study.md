# OpenHour: a case study

**Booking and payments for people who work by the hour.** Next.js, TypeScript and Postgres, live at [openhour-nine.vercel.app](https://openhour-nine.vercel.app), with a [demo](https://openhour-nine.vercel.app/#demo) you can try without signing up.

## The problem

Salons, barbers, make-up artists, tailors and physios in Lagos mostly take bookings by WhatsApp and phone. The owner keeps the diary in their head or a notebook. Customers wait for replies, two people get promised the same slot, and no-shows cost a morning's income because nobody paid anything up front.

I wanted one link a business can share. A customer opens it on their phone, picks a service, a person and a free time, and pays a deposit if there is one. The owner watches the booking arrive on a live diary, and the whole team hears about it.

## What I built

- **For customers:** a three- or four-step booking flow on the phone, a confirmation email with a calendar file, and a private link to move or cancel within the business's rules.
- **For the business:**
  - A Today diary with a column per person, a week calendar, a bookings list and a customer record.
  - Desk bookings for walk-ins and phone calls.
  - Owner, manager and staff roles.
  - Time off, suspensions and leavers, which hand bookings to a free colleague or cancel them with an apology and the nearest free times.
- **Behind it:** Paystack deposits with webhooks, Inngest for timers and emails, Pusher for live updates, and a demo with four sample businesses that rebuilds itself every night.

## Design

The idea was an appointment book: warm paper, dark ink, hairline rules and confident numbers. I avoided the gradients, glowing cards and emoji that make many web apps look the same.

<p>
  <img src="screenshots/phone-times.png" alt="Choosing a time on a phone" width="220">
  &nbsp;
  <img src="screenshots/dashboard-booking.png" alt="A booking open beside the day's diary" width="520">
</p>

- **Two densities.** The booking page is airy, with big tap targets and times in tabular numerals. The dashboard is compact, with 36px rows, because owners scan it all day.
- **Colour only for meaning.** Green means confirmed or selected, amber means held, and clay means cancelled or "now". Status is never colour alone: held bookings have a dashed edge, and every status has a word.
- **Plain copy.** "Someone just booked 14:30. Tap a nearby time to book it instead." The screen says what happened and what to do next.
- **Phones first for customers, and for owners too.** On a phone, the bookings and customers lists turn into cards rather than cutting off half a table.

## The hard parts

- **Double-booking** is prevented by a Postgres exclusion constraint, not application code, so it holds for every code path. A test fires 25 bookings for one slot at once against a real database, and exactly one wins.
- **Deposits** hold the time for 10 minutes. A durable timer releases it if the customer doesn't pay, and a late payment is confirmed if the time is still free or refunded automatically if not.
- **Webhooks** are signature-checked and idempotent, and the amount is always confirmed with Paystack, never taken from the browser.
- **Live updates** carry IDs only. Screens refetch through the server, so no customer data passes through the third party.

## The hardest bug

After adding team emails, the staff member and the owner should have been emailed about every new booking. In production, nothing arrived. Customers' own emails were fine, and every test passed.

Inngest's dashboard showed the `booking/team` events arriving, but with no function runs at all. Using its API, I listed recent events and their runs, which confirmed it: Inngest didn't know the new function existed. Inngest learns an app's functions when it's asked to sync, and my GitHub workflow did that on each deployment. But Vercel wasn't reporting deployments to GitHub for this project, so the workflow had never run.

I synced by hand to get emails flowing straight away. Then I rewrote the workflow: on every push to `main`, it polls a small `/api/version` endpoint until the live site reports the new commit, then syncs. While tracing events, I also noticed my local test runs were sending events to the real Inngest. They now switch background jobs off.

The lesson was that "the tests pass" and "it works in production" can fail for reasons no test of my code would catch. The fix that lasts is making the deploy check itself.

## By the numbers

- **259** unit tests, **57** integration tests against a real Postgres, and **38** end-to-end tests run on both a desktop and a phone, all in CI on every pull request
- **25** simultaneous bookings for one slot: **1** succeeds
- Lighthouse on the live booking page (mobile): **96–100** performance, **100** accessibility, **100** best practices. Performance started at 51–76; trimming the fonts from 345 KB to 63 KB and serving the demo note from the page's cache brought it up.
- **14** database migrations and nearly **40** pull requests

## What I learned

- **Put guarantees where they can't be skipped.** A database constraint protects code written next year; a check in one function protects only that function.
- **Model what happened, not just the current state.** Bookings keep their own customer name, and suspensions and time off record who decided them. Both came from bugs where one change quietly rewrote another record.
- **Background work needs its own observability.** A job that silently never runs looks exactly like a job with nothing to do.
- **Design for the person at the counter.** Most of the polish went into small moments: a slot taken while you typed, a booking that has to move to a colleague, a manager who shouldn't be able to undo the owner.
