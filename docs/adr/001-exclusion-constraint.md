# 001. A Postgres exclusion constraint prevents double-booking

**Status:** accepted

## Context

Two customers can choose the same time for the same person within milliseconds of each other. The usual approach is to check availability in code, then insert. Between the check and the insert, another request can do the same, so both succeed. The gap is small, but a booking page with a queue of customers at the start of a sale or a holiday weekend will find it.

Set-up and clean-up time make it harder. A 60-minute service with 15 minutes of clean-up blocks 75 minutes. A later booking must not start inside that tail, even though the appointments themselves don't overlap.

## Decision

Each booking stores the time it blocks as a timestamp range (`blocked`), including any buffer before and after. Postgres refuses any two live bookings for one staff member whose ranges overlap:

```sql
ALTER TABLE booking ADD CONSTRAINT booking_no_overlap
  EXCLUDE USING gist (staff_id WITH =, blocked WITH &&)
  WHERE (status IN ('held', 'confirmed'));
```

The application still checks availability first, so customers see only free times. But the constraint has the final say. `bookSlot` inserts and catches the violation (`23P01`), turning it into a "that time was just taken" result with nearby alternatives.

Every path that creates or moves a booking goes through the same constraint: online bookings, desk bookings, customers moving their own bookings, and the suspension hand-over.

## Alternatives considered

- **Check, then insert, in application code.** Simple, and wrong under concurrency.
- **`SELECT … FOR UPDATE` on the staff row, or an advisory lock per staff member.** Works, but every write path has to remember to take the lock, and a missed one is a silent bug. It also serialises bookings for one person even when they don't clash.
- **Serializable transactions.** Correct, but conflicts surface as retry errors on unrelated rows, and the retry loop is easy to get wrong.
- **A unique index on (staff, start time).** Only catches identical start times, not overlaps or buffers.

## Consequences

- Double-booking can't happen from any code path, including ones written later.
- Needs the `btree_gist` extension, which Neon provides.
- Statuses that don't hold time (cancelled, expired, completed, no-show) are excluded by the `WHERE` clause. Cancelling a booking frees its time with no extra work.
- The guarantee is proved by an integration test that fires 25 bookings for one slot at once against a real database and checks that exactly one succeeds ([`tests/integration/booking-race.test.ts`](../../tests/integration/booking-race.test.ts)).
