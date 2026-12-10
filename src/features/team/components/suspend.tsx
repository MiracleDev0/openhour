// The suspend controls on a staff member's page, and the review that lists
// what will happen to their bookings before anything changes.
import { formatInstant } from "@/core/time";
import type { CoverStep } from "@/features/team/cover";
import { liftSuspension } from "@/features/team/suspend-actions";
import { Button } from "@/ui/button";
import { SubmitButton } from "@/ui/submit-button";
import { Field, Input } from "@/ui/input";

/**
 * Picks the days, then goes to the review. A plain GET form: nothing changes
 * until the review's confirm button.
 */
export function SuspendDatesForm({
  staffId,
  today,
  values,
  errors = {},
}: {
  staffId: string;
  today: string;
  values?: { from?: string; until?: string };
  errors?: { from?: string; until?: string };
}) {
  return (
    <form
      action={`/dashboard/staff/${staffId}/suspend`}
      method="get"
      noValidate
      className="space-y-5"
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Suspended from" error={errors.from}>
          {(p) => (
            <Input
              {...p}
              type="date"
              name="from"
              min={today}
              defaultValue={values?.from ?? today}
              required
            />
          )}
        </Field>
        <Field
          label="Last day suspended"
          error={errors.until}
          hint="Leave empty to suspend until you lift it."
        >
          {(p) => (
            <Input
              {...p}
              type="date"
              name="until"
              min={today}
              defaultValue={values?.until}
            />
          )}
        </Field>
      </div>
      <Button type="submit" variant="secondary" className="w-full sm:w-auto">
        Review suspension
      </Button>
    </form>
  );
}

/** Current or upcoming suspension, with the button to lift it. */
export function SuspensionStatus({
  canLift,
  staffId,
  name,
  from,
  until,
  note,
  started,
  zone,
}: {
  /** False for a manager looking at a suspension the owner made. */
  canLift: boolean;
  staffId: string;
  name: string;
  from: Date;
  until: Date | null;
  note: string | null;
  started: boolean;
  zone: string;
}) {
  const day = (d: Date) => formatInstant(d, zone, "long");
  const text = started
    ? until
      ? `${name} is suspended until ${day(until)}.`
      : `${name} is suspended until you lift it.`
    : until
      ? `${name} will be suspended from ${day(from)} until ${day(until)}.`
      : `${name} will be suspended from ${day(from)} until you lift it.`;
  return (
    <div className="rounded-md border border-rule bg-surface p-4">
      <p className="text-sm font-medium">{text}</p>
      <p className="mt-1 text-sm text-ink-2">
        They can&apos;t be booked or sign in while suspended.
      </p>
      {note ? (
        <p className="mt-2 text-sm break-words text-ink-2">
          <span className="font-medium text-ink">Note: </span>
          {note}
        </p>
      ) : null}
      {canLift ? (
        <form action={liftSuspension} className="mt-4">
          <input type="hidden" name="staffId" value={staffId} />
          <SubmitButton variant="secondary" size="sm">
            {started ? "Lift suspension" : "Cancel suspension"}
          </SubmitButton>
        </form>
      ) : (
        <p className="mt-4 text-sm text-ink-2">
          The owner suspended {name}, so only the owner can lift it.
        </p>
      )}
    </div>
  );
}

/** What happens to each booking in the period. */
export function CoverPlan({
  plan,
  name,
  zone,
  when = "in this period",
}: {
  plan: CoverStep[];
  name: string;
  zone: string;
  /** Which bookings these are, as in "bookings in this period". */
  when?: string;
}) {
  if (!plan.length)
    return (
      <p className="text-sm text-ink-2">
        {name} has no bookings {when}.
      </p>
    );
  const moving = plan.filter((s) => s.to).length;
  return (
    <>
      <p className="text-sm text-ink-2">
        {moving === plan.length
          ? `All ${plan.length} of ${name}'s bookings ${when} move to a colleague at the same time. Each customer gets an email saying who they'll see.`
          : moving
            ? `${moving} of ${name}'s ${plan.length} bookings ${when} move to a colleague at the same time. No one is free for the rest, so they're cancelled: those customers get an apology email with other times to book, and any deposit back.`
            : `No one else is free at the times of ${name}'s ${plan.length === 1 ? "booking" : `${plan.length} bookings`}, so ${plan.length === 1 ? "it's" : "they're"} cancelled. Each customer gets an apology email with other times to book, and any deposit back.`}
      </p>
      <ul className="mt-4 divide-y divide-rule-2 rounded-md border border-rule bg-surface">
        {plan.map((s) => (
          <li
            key={s.bookingId}
            className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-2"
          >
            <span className="min-w-0">
              <span className="block text-sm tabular">
                {formatInstant(s.startsAt, zone, "day-time")}
              </span>
              <span className="block text-xs break-words text-ink-2">
                {s.customerName}, {s.serviceName}
              </span>
            </span>
            <span
              className={
                s.to ? "text-sm text-ledger" : "text-sm font-medium text-clay"
              }
            >
              {s.to ? `Moves to ${s.to.name}` : "Cancelled"}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
