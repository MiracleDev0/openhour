"use client";

import { useActionState } from "react";
import { Button } from "@/ui/button";
import { FormError } from "@/ui/form-error";
import { Field, Input } from "@/ui/input";
import { createDeskBooking } from "../desk-actions";

export type DeskTimeGroup = {
  label: string;
  slots: { start: string; label: string }[];
};

/** A choice shown as a pill; the radio inside does the work. */
function Choice({
  name,
  value,
  label,
  defaultChecked,
}: {
  name: string;
  value: string;
  label: string;
  defaultChecked?: boolean;
}) {
  return (
    <label className="relative flex h-11 cursor-pointer items-center justify-center rounded-sm border border-rule bg-surface px-3 text-base tabular transition-colors duration-150 hover:border-ink-3 has-checked:border-ink has-checked:bg-ink has-checked:text-paper has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink sm:h-10 sm:text-sm">
      <input
        type="radio"
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        className="sr-only"
      />
      {label}
    </label>
  );
}

/** The free times for the chosen day, then who it's for. */
export function DeskBookingForm({
  hidden,
  groups,
  emailNote,
}: {
  hidden: Record<string, string>;
  groups: DeskTimeGroup[];
  /** Says what the email would do. */
  emailNote: string;
}) {
  const [state, formAction, pending] = useActionState(createDeskBooking, {});
  const errors = state.fieldErrors ?? {};
  const v = state.values ?? {};
  return (
    <form action={formAction} noValidate className="space-y-8">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}

      <fieldset className="space-y-4" aria-describedby="time-error">
        <legend className="mb-3 text-xs font-medium">Time</legend>
        {errors.start ? (
          <p id="time-error" className="text-xs text-clay" role="alert">
            {errors.start}
          </p>
        ) : null}
        {groups.map((g) => (
          <div key={g.label}>
            <p className="mb-2 text-xs text-ink-2">{g.label}</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {g.slots.map((s) => (
                <Choice
                  key={s.start}
                  name="start"
                  value={s.start}
                  label={s.label}
                  defaultChecked={v.start === s.start}
                />
              ))}
            </div>
          </div>
        ))}
      </fieldset>

      <fieldset>
        <legend className="mb-3 text-xs font-medium">How they booked</legend>
        <div className="grid max-w-xs grid-cols-2 gap-2">
          <Choice
            name="channel"
            value="walk-in"
            label="Walk-in"
            defaultChecked={v.channel !== "phone"}
          />
          <Choice
            name="channel"
            value="phone"
            label="Phone call"
            defaultChecked={v.channel === "phone"}
          />
        </div>
      </fieldset>

      <div className="max-w-md space-y-5">
        <Field label="Their name" error={errors.name}>
          {(p) => (
            <Input
              {...p}
              name="name"
              autoComplete="off"
              defaultValue={v.name}
              required
            />
          )}
        </Field>
        <Field label="Phone" error={errors.phone}>
          {(p) => (
            <Input
              {...p}
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="0803 123 4567"
              defaultValue={v.phone}
              required
            />
          )}
        </Field>
        <Field label="Email (optional)" error={errors.email} hint={emailNote}>
          {(p) => (
            <Input
              {...p}
              name="email"
              type="email"
              inputMode="email"
              autoComplete="off"
              defaultValue={v.email}
            />
          )}
        </Field>
        <FormError message={state.formError} />
        <Button
          type="submit"
          size="lg"
          disabled={pending}
          aria-busy={pending || undefined}
        >
          {pending ? "Adding…" : "Add booking"}
        </Button>
      </div>
    </form>
  );
}
