"use client";

import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { Button } from "@/ui/button";
import { Field, Input } from "@/ui/input";
import { PasswordInput } from "@/ui/password-input";
import { signUp } from "../actions";

/** `children` is a slot inside the form, used for the streamed `next` field. */
export function SignUpForm({ children }: { children?: ReactNode }) {
  const [state, action, pending] = useActionState(signUp, {});
  const errors = state.fieldErrors ?? {};

  return (
    <form action={action} noValidate className="space-y-4">
      {children}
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
      <Field label="Email" error={errors.email}>
        {(p) => (
          <Input
            {...p}
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            defaultValue={state.values?.email}
            required
          />
        )}
      </Field>
      <Field
        label="Password"
        error={errors.password}
        hint="At least 8 characters."
      >
        {(p) => (
          <PasswordInput
            {...p}
            name="password"
            autoComplete="new-password"
            required
          />
        )}
      </Field>
      <Field label="Confirm password" error={errors.confirmPassword}>
        {(p) => (
          <PasswordInput
            {...p}
            name="confirmPassword"
            autoComplete="new-password"
            required
          />
        )}
      </Field>

      {state.formError ? (
        <p
          role="alert"
          className="rounded-sm border border-clay/30 bg-clay-tint px-3 py-2 text-sm text-clay"
        >
          {state.formError}
        </p>
      ) : null}

      <Button
        type="submit"
        className="w-full"
        size="lg"
        disabled={pending}
        aria-busy={pending}
      >
        {pending ? "Creating your account…" : "Create account"}
      </Button>
      <p className="text-center text-sm text-ink-2">
        Already have an account?{" "}
        <Link href="/sign-in" className="text-ink underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </form>
  );
}
