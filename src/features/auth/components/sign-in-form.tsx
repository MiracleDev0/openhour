"use client";

import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { Button } from "@/ui/button";
import { Field, Input } from "@/ui/input";
import { PasswordInput } from "@/ui/password-input";
import { signIn } from "../actions";

/** `children` is a slot inside the form, used for the streamed `next` field. */
export function SignInForm({ children }: { children?: ReactNode }) {
  const [state, action, pending] = useActionState(signIn, {});
  const errors = state.fieldErrors ?? {};

  return (
    <form action={action} noValidate className="space-y-4">
      {children}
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
      <Field label="Password" error={errors.password}>
        {(p) => (
          <PasswordInput
            {...p}
            name="password"
            autoComplete="current-password"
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
        {pending ? "Signing in…" : "Sign in"}
      </Button>
      <p className="text-center text-sm text-ink-2">
        New to OpenHour?{" "}
        <Link href="/sign-up" className="text-ink underline underline-offset-4">
          Create an account
        </Link>
      </p>
    </form>
  );
}
