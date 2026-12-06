"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/form";
import { Button } from "@/ui/button";
import { FormError } from "@/ui/form-error";
import { Field, Input } from "@/ui/input";
import { SavedNote } from "@/ui/saved-note";

type Values = { from: string; to: string; reason: string };
type TimeOffAction = (
  state: FormState<Values>,
  form: FormData,
) => Promise<FormState<Values>>;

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

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          variant="secondary"
          className="w-full sm:w-auto"
          disabled={pending}
          aria-busy={pending}
        >
          {pending ? "Adding…" : "Add time off"}
        </Button>
        <SavedNote show={!!state.saved && !pending} />
      </div>
    </form>
  );
}
