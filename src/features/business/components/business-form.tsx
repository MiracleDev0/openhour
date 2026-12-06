"use client";

import { useActionState, useState } from "react";
import { slugify } from "@/core/slug";
import { Button } from "@/ui/button";
import { Field, Input } from "@/ui/input";
import { Select } from "@/ui/select";
import { FormError } from "@/ui/form-error";
import { createBusiness } from "../actions";

const DEFAULT_ZONE = "Africa/Lagos";

/**
 * Onboarding step 1. `host` is shown in the booking-link preview; `zones` comes
 * from the server so the list is identical on both sides of hydration.
 */
export function BusinessForm({
  host,
  zones,
}: {
  host: string;
  zones: string[];
}) {
  const [state, action, pending] = useActionState(createBusiness, {});
  const [name, setName] = useState(state.values?.name ?? "");
  const errors = state.fieldErrors ?? {};
  // Once they edit the name, drop the old error so the link preview comes back.
  const nameError =
    name === (state.values?.name ?? "") ? errors.name : undefined;

  return (
    <form action={action} noValidate className="space-y-5">
      <Field
        label="Business name"
        error={nameError}
        hint={
          <>
            Your booking link:{" "}
            <span className="font-mono wrap-anywhere text-ink">
              {host}/{name.trim() ? slugify(name) : "your-business"}
            </span>
          </>
        }
      >
        {(p) => (
          <Input
            {...p}
            name="name"
            autoComplete="organization"
            placeholder="Ìfẹ́ Hair Studio"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        )}
      </Field>

      <Field
        label="Time zone"
        error={errors.timezone}
        hint="Your opening hours and bookings use this time zone."
      >
        {(p) => (
          <Select
            {...p}
            name="timezone"
            defaultValue={state.values?.timezone ?? DEFAULT_ZONE}
          >
            {zones.map((z) => (
              <option key={z} value={z}>
                {z.replaceAll("_", " ")}
              </option>
            ))}
          </Select>
        )}
      </Field>

      <Field
        label="Phone (optional)"
        error={errors.phone}
        hint="Shown on your booking page so customers can reach you."
      >
        {(p) => (
          <Input
            {...p}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="0803 123 4567"
            defaultValue={state.values?.phone}
          />
        )}
      </Field>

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
