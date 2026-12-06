"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/form";
import { Button } from "@/ui/button";
import { FormError } from "@/ui/form-error";
import { Field, Input } from "@/ui/input";
import { CheckboxField } from "@/ui/checkbox-field";
import { SavedNote } from "@/ui/saved-note";

type Values = { displayName: string; active: string; serviceIds: string };
type StaffAction = (
  state: FormState<Values>,
  form: FormData,
) => Promise<FormState<Values>>;

/** Name, services and whether they take bookings. Used to add and to edit. */
export function StaffForm({
  action,
  initial,
  services,
  mode,
}: {
  action: StaffAction;
  initial: { displayName: string; active: boolean; serviceIds: string[] };
  services: { id: string; name: string; active: boolean }[];
  mode: "create" | "edit";
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.fieldErrors ?? {};
  const v = state.values;
  const chosen = v ? (v.serviceIds ?? "").split(",") : initial.serviceIds;
  const active = v ? v.active === "on" : initial.active;

  return (
    <form action={formAction} noValidate className="max-w-xl space-y-6">
      <Field
        label="Name"
        error={errors.displayName}
        hint="As customers will see it when they book."
      >
        {(p) => (
          <Input
            {...p}
            name="displayName"
            autoComplete="off"
            placeholder="Kemi"
            defaultValue={v?.displayName ?? initial.displayName}
            required
          />
        )}
      </Field>

      {services.length ? (
        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-ink">
            Services they do
          </legend>
          <ul className="divide-y divide-rule-2 rounded-md border border-rule bg-surface">
            {services.map((s) => (
              <li key={s.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 px-4 py-2">
                  <input
                    type="checkbox"
                    name="serviceIds"
                    value={s.id}
                    defaultChecked={chosen.includes(s.id)}
                    className="size-4 accent-ledger"
                  />
                  <span className="min-w-0 break-words">{s.name}</span>
                  {!s.active ? (
                    <span className="text-xs text-ink-2">(hidden)</span>
                  ) : null}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      ) : null}

      {mode === "edit" ? (
        <CheckboxField
          name="active"
          defaultChecked={active}
          label="Takes bookings"
          description="Untick if they have left or are away for a long time. Their details are kept."
        />
      ) : null}

      <FormError message={state.formError} />

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          size="lg"
          className="w-full sm:w-auto"
          disabled={pending}
          aria-busy={pending}
        >
          {pending
            ? "Saving…"
            : mode === "create"
              ? "Add staff member"
              : "Save details"}
        </Button>
        <SavedNote show={!!state.saved && !pending} />
      </div>
    </form>
  );
}
