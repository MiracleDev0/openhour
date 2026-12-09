"use client";

import { useActionState, useRef } from "react";
import { Button } from "@/ui/button";
import { FormError } from "@/ui/form-error";
import { Field, Input } from "@/ui/input";
import { SavedNote } from "@/ui/saved-note";
import { Select } from "@/ui/select";
import { CheckboxField } from "@/ui/checkbox-field";
import {
  saveBookingLink,
  saveBusinessProfile,
  saveEmailCopies,
  savePolicies,
} from "../setup-actions";
import {
  ADVANCE_OPTIONS,
  CANCEL_OPTIONS,
  INTERVAL_OPTIONS,
  NOTICE_OPTIONS,
} from "../schema";

const textareaClass =
  "block w-full rounded-sm border border-rule bg-surface px-3 py-2 text-base text-ink transition-colors duration-150 placeholder:text-ink-3 hover:border-ink-3 focus-visible:border-ink focus-visible:outline-offset-0 aria-invalid:border-clay sm:text-sm";

function SubmitRow({
  pending,
  saved,
  label,
}: {
  pending: boolean;
  saved?: boolean;
  label: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        type="submit"
        size="lg"
        className="w-full sm:w-auto"
        disabled={pending}
        aria-busy={pending}
      >
        {pending ? "Saving…" : label}
      </Button>
      <SavedNote show={!!saved && !pending} />
    </div>
  );
}

export type ProfileInitial = {
  name: string;
  timezone: string;
  phone: string | null;
  address: string | null;
  about: string | null;
};

export function BusinessProfileForm({
  initial,
  zones,
  link,
}: {
  initial: ProfileInitial;
  zones: string[];
  link: string;
}) {
  const [state, action, pending] = useActionState(saveBusinessProfile, {});
  const errors = state.fieldErrors ?? {};
  const v = state.values;

  return (
    <form action={action} noValidate className="max-w-xl space-y-5">
      <Field
        label="Business name"
        error={errors.name}
        hint={
          <>
            Renaming doesn&apos;t change your link,{" "}
            <span className="font-mono wrap-anywhere text-ink">{link}</span>.
            You can change it under Your booking link.
          </>
        }
      >
        {(p) => (
          <Input
            {...p}
            name="name"
            autoComplete="organization"
            defaultValue={v?.name ?? initial.name}
            required
          />
        )}
      </Field>
      <Field label="Phone (optional)" error={errors.phone}>
        {(p) => (
          <Input
            {...p}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="0803 123 4567"
            defaultValue={v?.phone ?? initial.phone ?? ""}
          />
        )}
      </Field>
      <Field label="Address (optional)" error={errors.address}>
        {(p) => (
          <Input
            {...p}
            name="address"
            autoComplete="street-address"
            placeholder="12 Admiralty Way, Lekki"
            defaultValue={v?.address ?? initial.address ?? ""}
          />
        )}
      </Field>
      <Field
        label="About (optional)"
        error={errors.about}
        hint="A sentence or two for your booking page."
      >
        {(p) => (
          <textarea
            {...p}
            name="about"
            rows={3}
            defaultValue={v?.about ?? initial.about ?? ""}
            className={textareaClass}
          />
        )}
      </Field>
      <Field
        label="Time zone"
        error={errors.timezone}
        hint="Opening hours and bookings use this time zone."
      >
        {(p) => (
          <Select
            {...p}
            name="timezone"
            defaultValue={v?.timezone ?? initial.timezone}
          >
            {zones.map((z) => (
              <option key={z} value={z}>
                {z.replaceAll("_", " ")}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <FormError message={state.formError} />
      <SubmitRow pending={pending} saved={state.saved} label="Save details" />
    </form>
  );
}

export type PoliciesInitial = {
  minNoticeMin: number;
  maxAdvanceDays: number;
  cancelWindowHours: number;
  slotIntervalMin: number;
};

/** Each rule is a plain question, and each answer says exactly what happens. */
function Rule({
  label,
  name,
  options,
  value,
  error,
}: {
  label: string;
  name: keyof PoliciesInitial;
  options: readonly (readonly [number, string])[];
  value: string;
  error?: string;
}) {
  return (
    <Field label={label} error={error}>
      {(p) => (
        <Select {...p} name={name} defaultValue={value}>
          {options.map(([n, label]) => (
            <option key={n} value={n}>
              {label}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

export function PoliciesForm({ initial }: { initial: PoliciesInitial }) {
  const [state, action, pending] = useActionState(savePolicies, {});
  const errors = state.fieldErrors ?? {};
  const v = state.values;
  const value = (k: keyof PoliciesInitial) => v?.[k] ?? String(initial[k]);

  return (
    <form action={action} noValidate className="max-w-xl space-y-5">
      <Rule
        label="How soon can customers book?"
        name="minNoticeMin"
        options={NOTICE_OPTIONS}
        value={value("minNoticeMin")}
        error={errors.minNoticeMin}
      />
      <Rule
        label="How far ahead can customers book?"
        name="maxAdvanceDays"
        options={ADVANCE_OPTIONS}
        value={value("maxAdvanceDays")}
        error={errors.maxAdvanceDays}
      />
      <Rule
        label="When can customers cancel for free?"
        name="cancelWindowHours"
        options={CANCEL_OPTIONS}
        value={value("cancelWindowHours")}
        error={errors.cancelWindowHours}
      />
      <Rule
        label="How often should appointments start?"
        name="slotIntervalMin"
        options={INTERVAL_OPTIONS}
        value={value("slotIntervalMin")}
        error={errors.slotIntervalMin}
      />
      <p className="text-xs text-ink-2">Deposits are set on each service.</p>
      <FormError message={state.formError} />
      <SubmitRow pending={pending} saved={state.saved} label="Save rules" />
    </form>
  );
}

/**
 * The booking link, changed on its own so a small rename doesn't move it.
 * Old links keep working: they redirect to this one.
 */
export function BookingLinkForm({
  host,
  slug,
  suggestion,
  previous,
}: {
  host: string;
  slug: string;
  /** From the business's current name, if it differs from the link. */
  suggestion: string | null;
  /** Links used before, which now redirect here. */
  previous: string[];
}) {
  const [state, action, pending] = useActionState(saveBookingLink, {});
  const input = useRef<HTMLInputElement>(null);
  const errors = state.fieldErrors ?? {};
  return (
    <form action={action} noValidate className="max-w-xl space-y-5">
      <Field
        label="Booking link"
        error={errors.slug}
        hint="Safe to change: anyone who opens an old link is sent to the new one, including links in emails customers already have."
      >
        {(p) => (
          <div className="flex items-stretch">
            <span
              aria-hidden
              className="flex items-center rounded-l-sm border border-r-0 border-rule bg-rule-2 px-3 font-mono text-sm text-ink-2"
            >
              {host}/
            </span>
            <Input
              {...p}
              ref={input}
              name="slug"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              className="rounded-l-none font-mono"
              defaultValue={state.values?.slug ?? slug}
              required
            />
          </div>
        )}
      </Field>
      {suggestion ? (
        <p className="text-sm text-ink-2">
          From your name:{" "}
          <button
            type="button"
            className="font-mono text-ink underline decoration-rule underline-offset-4 hover:decoration-ink"
            onClick={() => {
              if (input.current) {
                input.current.value = suggestion;
                input.current.focus();
              }
            }}
          >
            {suggestion}
          </button>
        </p>
      ) : null}
      <FormError message={state.formError} />
      <SubmitRow pending={pending} saved={state.saved} label="Save link" />
      {previous.length ? (
        <p className="text-sm text-ink-2">
          Old links that send people here:{" "}
          {previous.map((p, i) => (
            <span key={p}>
              {i ? ", " : ""}
              <span className="font-mono">
                {host}/{p}
              </span>
            </span>
          ))}
        </p>
      ) : null}
    </form>
  );
}

/** Whether the owner gets a copy of every email the team gets about bookings. */
export function EmailCopiesForm({ initial }: { initial: boolean }) {
  const [state, formAction, pending] = useActionState(saveEmailCopies, {});
  const on = state.values ? state.values.ownerEmailCopies === "on" : initial;
  return (
    <form action={formAction} className="space-y-5">
      <CheckboxField
        name="ownerEmailCopies"
        defaultChecked={on}
        label="Email me about every booking"
        description="A copy whenever someone on your team gets a booking, or one is moved or cancelled. Bookings with you are always emailed to you."
      />
      <FormError message={state.formError} />
      <SubmitRow pending={pending} saved={state.saved} label="Save" />
    </form>
  );
}
