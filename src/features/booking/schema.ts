import { z } from "zod";

/** What the customer types. Three fields, each saying how to fix a problem. */
export const customerDetailsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Enter your name")
    .max(80, "Keep your name under 80 characters"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Enter an email address like name@example.com")),
  phone: z
    .string()
    .trim()
    .refine(
      (v) => /^\+?[0-9 ()-]{7,20}$/.test(v),
      "Enter a phone number like 0803 123 4567",
    ),
});

/** The chosen slot, carried through the form as hidden fields. */
export const slotChoiceSchema = z.object({
  serviceId: z.uuid(),
  /** "any" or a staff id. */
  staff: z.union([z.literal("any"), z.uuid()]),
  start: z.iso.datetime({ offset: true }).transform((v) => new Date(v)),
  key: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
});
