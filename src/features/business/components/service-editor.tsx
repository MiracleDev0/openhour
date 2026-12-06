"use client";

import Link from "next/link";
import { useActionState } from "react";
import { formatNaira } from "@/core/money";
import type { FormState } from "@/lib/form";
import { Button, buttonVariants } from "@/ui/button";
import { CheckboxField } from "@/ui/checkbox-field";
import { FormError } from "@/ui/form-error";
import { Field, Input } from "@/ui/input";
import { Select } from "@/ui/select";
import { BUFFER_OPTIONS, DURATION_OPTIONS } from "../schema";
import { durationLabel } from "./duration";

type Values = {
  name: string;
  description: string;
  durationMin: string;
  priceKobo: string;
  depositKobo: string;
  bufferBeforeMin: string;
  bufferAfterMin: string;
  active: string;
  staffIds: string;
};

type ServiceAction = (
  state: FormState<Values>,
  form: FormData,
) => Promise<FormState<Values>>;

export type ServiceInitial = {
  name: string;
  description: string | null;
  durationMin: number;
  priceKobo: number;
  depositKobo: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
  active: boolean;
  staffIds: string[];
};

/** Kobo as the owner would type it: 2500000 → "25,000". */
const nairaInput = (kobo: number) =>
  kobo ? formatNaira(kobo).replace("₦", "") : "";

export function ServiceEditor({
  action,
  initial,
  team,
  submitLabel,
}: {
  action: ServiceAction;
  initial: ServiceInitial;
  team: { id: string; displayName: string; active: boolean }[];
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const errors = state.fieldErrors ?? {};
  const v = state.values;
  // After a failed save, show what they ticked rather than what was stored.
  const chosenStaff = v ? (v.staffIds ?? "").split(",") : initial.staffIds;
  const active = v ? v.active === "on" : initial.active;

  return (
    <form action={formAction} noValidate className="max-w-xl space-y-6">
      <Field label="Service" error={errors.name}>
        {(p) => (
          <Input
            {...p}
            name="name"
            placeholder="Silk press"
            autoComplete="off"
            defaultValue={v?.name ?? initial.name}
            required
          />
        )}
      </Field>

      <Field
        label="Description (optional)"
        error={errors.description}
        hint="A line or two customers see when choosing."
      >
        {(p) => (
          <textarea
            {...p}
            name="description"
            rows={3}
            defaultValue={v?.description ?? initial.description ?? ""}
            className="block w-full rounded-sm border border-rule bg-surface px-3 py-2 text-base text-ink transition-colors duration-150 placeholder:text-ink-3 hover:border-ink-3 focus-visible:border-ink focus-visible:outline-offset-0 aria-invalid:border-clay sm:text-sm"
          />
        )}
      </Field>

      <div className="grid gap-5 sm:grid-cols-3">
        <Field label="How long it takes" error={errors.durationMin}>
          {(p) => (
            <Select
              {...p}
              name="durationMin"
              defaultValue={v?.durationMin ?? String(initial.durationMin)}
            >
              {DURATION_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {durationLabel(m)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Price (₦)" error={errors.priceKobo}>
          {(p) => (
            <Input
              {...p}
              name="priceKobo"
              inputMode="decimal"
              placeholder="25,000"
              autoComplete="off"
              defaultValue={v?.priceKobo ?? nairaInput(initial.priceKobo)}
              className="tabular"
              required
            />
          )}
        </Field>
        <Field
          label="Deposit (₦, optional)"
          error={errors.depositKobo}
          hint="Paid when booking."
        >
          {(p) => (
            <Input
              {...p}
              name="depositKobo"
              inputMode="decimal"
              placeholder="5,000"
              autoComplete="off"
              defaultValue={v?.depositKobo ?? nairaInput(initial.depositKobo)}
              className="tabular"
            />
          )}
        </Field>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-xs font-medium text-ink">
          Time to keep free
        </legend>
        <p className="text-xs text-ink-2">
          For setting up or cleaning. Customers can&apos;t book these minutes.
        </p>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Before" error={errors.bufferBeforeMin}>
            {(p) => (
              <Select
                {...p}
                name="bufferBeforeMin"
                defaultValue={
                  v?.bufferBeforeMin ?? String(initial.bufferBeforeMin)
                }
              >
                {BUFFER_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {m ? `${m} minutes` : "None"}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="After" error={errors.bufferAfterMin}>
            {(p) => (
              <Select
                {...p}
                name="bufferAfterMin"
                defaultValue={
                  v?.bufferAfterMin ?? String(initial.bufferAfterMin)
                }
              >
                {BUFFER_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {m ? `${m} minutes` : "None"}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
      </fieldset>

      <fieldset
        aria-describedby={errors.staffIds ? "staff-error" : undefined}
        className="space-y-2"
      >
        <legend className="text-xs font-medium text-ink">Who does it</legend>
        <ul className="divide-y divide-rule-2 rounded-md border border-rule bg-surface">
          {team.map((s) => (
            <li key={s.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 px-4 py-2">
                <input
                  type="checkbox"
                  name="staffIds"
                  value={s.id}
                  defaultChecked={chosenStaff.includes(s.id)}
                  className="size-4 accent-ledger"
                />
                <span>{s.displayName}</span>
                {!s.active ? (
                  <span className="text-xs text-ink-2">
                    (not taking bookings)
                  </span>
                ) : null}
              </label>
            </li>
          ))}
        </ul>
        {errors.staffIds ? (
          <p id="staff-error" className="text-xs text-clay">
            {errors.staffIds}
          </p>
        ) : null}
      </fieldset>

      <CheckboxField
        name="active"
        defaultChecked={active}
        label="Show on my booking page"
        description="Untick to stop new bookings without losing the service."
      />

      <FormError message={state.formError} />

      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          size="lg"
          className="w-full sm:w-auto"
          disabled={pending}
          aria-busy={pending}
        >
          {pending ? "Saving…" : submitLabel}
        </Button>
        <Link
          href="/dashboard/services"
          className={buttonVariants({
            variant: "ghost",
            size: "lg",
            className: "w-full sm:w-auto",
          })}
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}
