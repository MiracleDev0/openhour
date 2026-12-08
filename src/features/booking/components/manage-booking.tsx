"use client";

import { useActionState, useState } from "react";
import { cn } from "@/lib/cn";
import { Button } from "@/ui/button";
import { FormError } from "@/ui/form-error";
import { controlClass, Field } from "@/ui/input";
import type { ManageState } from "../actions";

/**
 * Cancelling from the customer's own page. It says what happens to their
 * deposit before they confirm, and a reason is optional.
 */
export function CancelMyBooking({
  action,
  consequence,
}: {
  action: (state: ManageState, form: FormData) => Promise<ManageState>;
  /** "Cancelling is free…" or "Your ₦10,000 deposit won't be refunded." */
  consequence: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(action, {});

  if (!open)
    return (
      <Button variant="secondary" size="lg" onClick={() => setOpen(true)}>
        Cancel booking…
      </Button>
    );

  return (
    <form
      action={formAction}
      className="space-y-4 rounded-md border border-clay/30 bg-surface p-5"
    >
      <p className="font-medium">Cancel this booking?</p>
      <p className="text-sm">{consequence}</p>
      <Field label="Anything the business should know? (optional)">
        {(props) => (
          <textarea
            {...props}
            name="reason"
            rows={2}
            maxLength={300}
            className={cn(controlClass, "h-auto py-2 sm:h-auto")}
          />
        )}
      </Field>
      <FormError message={state.error} />
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant="destructive"
          size="lg"
          disabled={pending}
          aria-busy={pending || undefined}
        >
          {pending ? "Cancelling…" : "Yes, cancel it"}
        </Button>
        <Button
          variant="ghost"
          size="lg"
          disabled={pending}
          onClick={() => setOpen(false)}
        >
          Keep my booking
        </Button>
      </div>
    </form>
  );
}

export type TimeGroup = {
  label: string;
  slots: { start: string; label: string }[];
};

/**
 * Free times as buttons: choosing one moves the booking straight away. If
 * someone took it in the meantime, the error says so and the rest stay.
 */
export function NewTimeForm({
  action,
  groups,
}: {
  action: (state: ManageState, form: FormData) => Promise<ManageState>;
  groups: TimeGroup[];
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-5" aria-busy={pending}>
      <FormError message={state.error} />
      {groups.map((g) => (
        <div key={g.label}>
          <h3 className="mb-2 text-xs font-medium text-ink-2">{g.label}</h3>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {g.slots.map((s) => (
              <li key={s.start}>
                <button
                  type="submit"
                  name="start"
                  value={s.start}
                  disabled={pending}
                  aria-label={`Move to ${s.label}`}
                  className="flex h-11 w-full items-center justify-center rounded-sm border border-rule bg-surface text-base tabular transition-colors duration-150 hover:border-ink disabled:opacity-50 sm:h-10 sm:text-sm"
                >
                  {s.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </form>
  );
}
