"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/ui/button";
import { FormError } from "@/ui/form-error";
import { Field, Input } from "@/ui/input";
import type { BookingFormState } from "../actions";

type BookAction = (
  state: BookingFormState,
  form: FormData,
) => Promise<BookingFormState>;

/** Name, email and phone, with the chosen slot carried in hidden fields. */
export function DetailsForm({
  action,
  hidden,
  alternativeHref,
  deposit = false,
}: {
  action: BookAction;
  hidden: { serviceId: string; staff: string; start: string; key: string };
  /** Builds the link for an alternative start time. */
  alternativeHref: string;
  /** The next step is paying, so say so. */
  deposit?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.fieldErrors ?? {};

  if (state.taken) {
    return (
      <div role="alert" className="space-y-4">
        <p className="rounded-sm border border-held/40 bg-held-tint px-3 py-2 text-sm text-held">
          {state.taken.message}
        </p>
        {state.taken.alternatives.length ? (
          <ul className="flex flex-wrap gap-2">
            {state.taken.alternatives.map((a) => (
              <li key={a.start}>
                <Link
                  href={`${alternativeHref}&start=${encodeURIComponent(a.start)}`}
                  className="inline-flex h-11 items-center rounded-sm border border-rule bg-surface px-4 text-sm tabular hover:border-ink"
                >
                  {a.label}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }

  return (
    <form action={formAction} noValidate className="space-y-5">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Field label="Your name" error={errors.name}>
        {(p) => (
          <Input
            {...p}
            name="name"
            autoComplete="name"
            defaultValue={state.values?.name}
            required
          />
        )}
      </Field>
      <Field
        label="Email"
        error={errors.email}
        hint="We'll send your booking details here."
      >
        {(p) => (
          <Input
            {...p}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            defaultValue={state.values?.email}
            required
          />
        )}
      </Field>
      <Field
        label="Phone"
        error={errors.phone}
        hint="In case the business needs to reach you."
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
            required
          />
        )}
      </Field>
      <FormError message={state.formError} />
      <Button
        type="submit"
        size="lg"
        className="w-full"
        disabled={pending}
        aria-busy={pending}
      >
        {pending
          ? "Booking…"
          : deposit
            ? "Continue to payment"
            : "Confirm booking"}
      </Button>
    </form>
  );
}
