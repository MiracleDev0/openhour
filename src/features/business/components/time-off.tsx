"use client";

import { useActionState } from "react";
import type { TimeOffState } from "@/features/business/setup-actions";
import { Button } from "@/ui/button";
import { FormError } from "@/ui/form-error";
import { Field, Input } from "@/ui/input";
import { SavedNote } from "@/ui/saved-note";

type TimeOffAction = (
  state: TimeOffState,
  form: FormData,
) => Promise<TimeOffState>;

/** Add whole days off. `today` is in the business's time zone. */
export function TimeOffForm({
  action,
  today,
}: {
  action: TimeOffAction;
  today: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.fieldErrors ?? {};
  const v = state.values;

  return (
    <form action={formAction} noValidate className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="First day off" error={errors.from}>
          {(p) => (
            <Input
              {...p}
              type="date"
              name="from"
              min={today}
              defaultValue={v?.from}
              required
            />
          )}
        </Field>
        <Field
          label="Last day off"
          error={errors.to}
          hint="Leave empty for a single day."
        >
          {(p) => (
            <Input
              {...p}
              type="date"
              name="to"
              min={today}
              defaultValue={v?.to}
            />
          )}
        </Field>
      </div>
      <Field
        label="Note (optional)"
        error={errors.reason}
        hint="Only you see this."
      >
        {(p) => (
          <Input
            {...p}
            name="reason"
            autoComplete="off"
            placeholder="Holiday"
            defaultValue={v?.reason}
          />
        )}
      </Field>

      <FormError message={state.formError} />

      {state.review ? (
        <div
          role="alert"
          className="rounded-md border border-held/40 bg-held-tint p-4"
        >
          <input type="hidden" name="reviewed" value={state.review.reviewed} />
          <p className="text-sm font-medium">
            {state.review.rows.length === 1
              ? "There's a booking in these days."
              : `There are ${state.review.rows.length} bookings in these days.`}{" "}
            Adding the time off will do this:
          </p>
          <ul className="mt-3 divide-y divide-rule-2 rounded-md border border-rule bg-surface">
            {state.review.rows.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-2"
              >
                <span className="min-w-0">
                  <span className="block text-sm tabular">{r.when}</span>
                  <span className="block text-xs break-words text-ink-2">
                    {r.who}
                  </span>
                </span>
                <span
                  className={
                    r.outcome === "Cancelled"
                      ? "text-sm font-medium text-clay"
                      : "text-sm text-ledger"
                  }
                >
                  {r.outcome}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-ink-2">
            Moved customers get an email saying who they&apos;ll see. Cancelled
            ones get an apology with other times to book, and any deposit back.
          </p>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          variant="secondary"
          className="w-full sm:w-auto"
          disabled={pending}
          aria-busy={pending}
        >
          {pending
            ? "Adding…"
            : state.review
              ? "Add time off and update bookings"
              : "Add time off"}
        </Button>
        <SavedNote show={!!state.saved && !pending} />
        {state.note && !pending ? (
          <p role="status" className="text-sm text-ink-2">
            {state.note}
          </p>
        ) : null}
      </div>
    </form>
  );
}
