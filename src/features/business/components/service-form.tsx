"use client";

import { useActionState } from "react";
import { Button } from "@/ui/button";
import { FormError } from "@/ui/form-error";
import { Field, Input } from "@/ui/input";
import { Select } from "@/ui/select";
import { createFirstService } from "../actions";
import { DURATION_OPTIONS } from "../schema";

function durationLabel(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} minutes`;
  return `${h} hour${h > 1 ? "s" : ""}${m ? ` ${m} minutes` : ""}`;
}

/** Onboarding step 3: the first thing customers can book. */
export function ServiceForm() {
  const [state, action, pending] = useActionState(createFirstService, {});
  const errors = state.fieldErrors ?? {};

  return (
    <form action={action} noValidate className="space-y-5">
      <Field label="Service" error={errors.name}>
        {(p) => (
          <Input
            {...p}
            name="name"
            placeholder="Silk press"
            autoComplete="off"
            defaultValue={state.values?.name}
            required
          />
        )}
      </Field>

      <Field label="How long it takes" error={errors.durationMin}>
        {(p) => (
          <Select
            {...p}
            name="durationMin"
            defaultValue={state.values?.durationMin ?? "60"}
          >
            {DURATION_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {durationLabel(m)}
              </option>
            ))}
          </Select>
        )}
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Price (₦)" error={errors.priceKobo}>
          {(p) => (
            <Input
              {...p}
              name="priceKobo"
              inputMode="decimal"
              placeholder="25,000"
              autoComplete="off"
              defaultValue={state.values?.priceKobo}
              className="tabular"
              required
            />
          )}
        </Field>
        <Field
          label="Deposit (₦, optional)"
          error={errors.depositKobo}
          hint="Paid when booking. Leave empty for none."
        >
          {(p) => (
            <Input
              {...p}
              name="depositKobo"
              inputMode="decimal"
              placeholder="5,000"
              autoComplete="off"
              defaultValue={state.values?.depositKobo}
              className="tabular"
            />
          )}
        </Field>
      </div>

      <FormError message={state.formError} />

      <Button
        type="submit"
        size="lg"
        className="w-full sm:w-auto"
        disabled={pending}
        aria-busy={pending}
      >
        {pending ? "Saving…" : "Continue"}
      </Button>
    </form>
  );
}
