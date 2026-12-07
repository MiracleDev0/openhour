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
  pickTimeHref,
  deposit = false,
}: {
  action: BookAction;
  hidden: { serviceId: string; staff: string; start: string; key: string };
  /** Back to the full list of times. */
  pickTimeHref: string;
  /** The next step is paying, so say so. */
  deposit?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.fieldErrors ?? {};

  if (state.taken) {
    // Each nearby time books straight away with the details already entered.
    // The slot key is reused: nothing was booked with it, so it's still unused.
    const carried = { ...hidden, ...state.values };
    return (
      <form action={formAction} className="space-y-4">
        {Object.entries(carried).map(([name, value]) =>
          name === "start" ? null : (
            <input key={name} type="hidden" name={name} value={value ?? ""} />
          ),
        )}
        <p
          role="alert"
          className="rounded-sm border border-held/40 bg-held-tint px-3 py-2 text-sm text-held"
        >
          {state.taken.message}
        </p>
        {state.taken.alternatives.length ? (
          <ul className="flex flex-wrap gap-2">
            {state.taken.alternatives.map((a) => (
              <li key={a.start}>
                <button
                  type="submit"
                  name="start"
                  value={a.start}
                  disabled={pending}
                  aria-label={`${deposit ? "Hold" : "Book"} ${a.label}`}
                  className="inline-flex h-11 items-center rounded-sm border border-rule bg-surface px-4 text-sm tabular hover:border-ink disabled:opacity-60"
                >
                  {a.label}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="text-sm text-ink-2" aria-live="polite">
          {pending ? (
            "Booking…"
          ) : (
            <Link href={pickTimeHref} className="underline underline-offset-4">
              See all times
            </Link>
          )}
        </p>
      </form>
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
