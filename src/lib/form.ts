import type { z } from "zod";

export type FieldErrors<T> = Partial<Record<keyof T, string>>;

/** What a form's Server Action returns when it doesn't redirect. */
export type FormState<T> = {
  /** What the person typed, so the form keeps it after an error (never passwords). */
  values?: Partial<Record<keyof T, string>>;
  fieldErrors?: FieldErrors<T>;
  formError?: string;
  /** Set when an in-place edit saved, so the form can say so. */
  saved?: boolean;
};

/** First message per field, in the shape forms render. */
export function fieldErrors<T>(error: z.ZodError<T>): FieldErrors<T> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? String(issue.path[0]) : "_form";
    out[key] ??= issue.message;
  }
  return out as FieldErrors<T>;
}

/** Text of a form field, "" when missing. */
export const formText = (form: FormData, key: string) =>
  String(form.get(key) ?? "");

/** Postgres unique-constraint violation, optionally on a specific constraint. */
export function isUniqueViolation(
  error: unknown,
  constraint?: string,
): boolean {
  const cause =
    (error as { cause?: { code?: string; constraint?: string } })?.cause ??
    error;
  const pg = cause as { code?: string; constraint?: string };
  return pg?.code === "23505" && (!constraint || pg.constraint === constraint);
}
