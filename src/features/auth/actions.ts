"use server";

import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/server/auth";
import {
  fieldErrors,
  safeNext,
  signInSchema,
  signUpSchema,
  type FieldErrors,
} from "./schema";

export type AuthFormState<T> = {
  /** What the person typed, so the form keeps it after an error (never the password). */
  values?: Partial<Record<keyof T, string>>;
  fieldErrors?: FieldErrors<T>;
  formError?: string;
};

type SignUp = {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
};
type SignIn = { email: string; password: string };

const text = (form: FormData, key: string) => String(form.get(key) ?? "");

export async function signUp(
  _: AuthFormState<SignUp>,
  form: FormData,
): Promise<AuthFormState<SignUp>> {
  const values = { name: text(form, "name"), email: text(form, "email") };
  const parsed = signUpSchema.safeParse({
    ...values,
    password: text(form, "password"),
    confirmPassword: text(form, "confirmPassword"),
  });
  if (!parsed.success)
    return { values, fieldErrors: fieldErrors(parsed.error) };

  try {
    await auth.api.signUpEmail({ body: parsed.data, headers: await headers() });
  } catch (error) {
    if (
      error instanceof APIError &&
      String(error.body?.code).startsWith("USER_ALREADY_EXISTS")
    ) {
      return {
        values,
        fieldErrors: {
          email: "There's already an account with this email. Sign in instead.",
        },
      };
    }
    console.error("sign-up failed", error);
    return {
      values,
      formError:
        "We couldn't create your account just now. Try again in a minute.",
    };
  }

  // Invited staff come back to their invite; new owners set up their business.
  redirect(safeNext(form.get("next"), "/onboarding"));
}

export async function signIn(
  _: AuthFormState<SignIn>,
  form: FormData,
): Promise<AuthFormState<SignIn>> {
  const values = { email: text(form, "email") };
  const parsed = signInSchema.safeParse({
    ...values,
    password: text(form, "password"),
  });
  if (!parsed.success)
    return { values, fieldErrors: fieldErrors(parsed.error) };

  try {
    await auth.api.signInEmail({ body: parsed.data, headers: await headers() });
  } catch (error) {
    if (error instanceof APIError && error.status === "UNAUTHORIZED") {
      return {
        values,
        formError:
          "That email and password don't match. Check both and try again.",
      };
    }
    console.error("sign-in failed", error);
    return {
      values,
      formError: "We couldn't sign you in just now. Try again in a minute.",
    };
  }

  redirect(safeNext(form.get("next")));
}

/** Optional `next` field: where to go after signing back in. */
export async function signOut(form?: FormData) {
  await auth.api.signOut({ headers: await headers() });
  const next = form?.get("next");
  redirect(
    typeof next === "string" && safeNext(next) === next
      ? `/sign-in?next=${encodeURIComponent(next)}`
      : "/sign-in",
  );
}
