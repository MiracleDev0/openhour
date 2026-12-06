import { z } from "zod";

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter an email address like name@example.com"));

export const signUpSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Enter your name")
      .max(80, "Keep your name under 80 characters"),
    email,
    password: z
      .string()
      .min(8, "Use at least 8 characters")
      .max(128, "Use 128 characters or fewer"),
    confirmPassword: z.string().min(1, "Type your password again"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "The passwords don't match. Type the same password in both boxes.",
  })
  // Only the fields an account needs leave the form.
  .transform(({ name, email, password }) => ({ name, email, password }));

export const signInSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password"),
});

export type FieldErrors<T> = Partial<Record<keyof T, string>>;

/** First message per field, in the shape forms render. */
export function fieldErrors<T>(error: z.ZodError<T>): FieldErrors<T> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0]);
    out[key] ??= issue.message;
  }
  return out as FieldErrors<T>;
}

/** Only same-site paths, so `?next=` can't send people to another site. */
export function safeNext(value: unknown, fallback = "/dashboard"): string {
  return typeof value === "string" &&
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.startsWith("/\\")
    ? value
    : fallback;
}
