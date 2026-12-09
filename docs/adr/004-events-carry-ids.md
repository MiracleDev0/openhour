# 004. Live events carry IDs; screens refetch through the server

**Status:** accepted

## Context

An owner with the dashboard open should see a new booking arrive without reloading. A customer choosing a time should see a time disappear when someone else takes it. Vercel functions can't hold WebSockets, so the push goes through Pusher Channels, a third party.

Whatever goes through Pusher leaves our servers. A dashboard event full of customer names and phone numbers would put personal data on a third party's wires, and would also have to repeat the server's permission rules (a staff member sees only their own bookings).

## Decision

Events carry IDs and dates only, never names or details:

- The business's private channel says "booking X is new" or "booking X changed".
- The booking page's public channel says only "these dates changed".

On an event, the screen asks the server for fresh data (`router.refresh()`), which goes through the usual permission checks. Changes close together are grouped into one refetch.

The private channel is authorised by `/api/pusher/auth`, which admits only signed-in members of that business. It takes the business from their session, never from the request. Events are sent after the database transaction commits, so a screen never shows a booking that is then rolled back.

## Alternatives considered

- **Send the full booking in the event.** Faster by one request, but leaks personal data to Pusher and duplicates permission logic on the client.
- **Polling every few seconds.** No third party, but slow to notice changes and wasteful when nothing changes.
- **A long-lived WebSocket server.** Not possible on Vercel functions without hosting something else.

## Consequences

- No personal data passes through Pusher, and permissions live only on the server.
- A missed event costs freshness, not correctness: the dashboard also refetches when you come back to the tab.
- Each event costs one server round-trip, which is fine at the volume a business has.
- Tested end to end with a real Pusher app ([`e2e/live.spec.ts`](../../e2e/live.spec.ts)), including a check that outsiders can't join another business's channel.
