import { z } from "zod";
import {
  isOpenAnyDay,
  validateWeeklyHours,
  WEEKDAYS,
  type WeeklyHours,
} from "@/core/hours";
import { parseNaira } from "@/core/money";
import { isValidTimeZone } from "@/core/time";

export const businessDetailsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Enter your business name")
    .max(80, "Keep the name under 80 characters"),
  timezone: z
    .string()
    .refine(isValidTimeZone, "Choose your time zone from the list"),
  phone: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || /^\+?[0-9 ()-]{7,20}$/.test(v),
      "Enter a phone number like 0803 123 4567, or leave it empty",
    )
    .transform((v) => v || null),
});

const range = z.object({
  start: z.number().int(),
  end: z.number().int(),
});

/** Weekly hours arrive from the form as JSON in one field. */
export const weeklyHoursSchema = z
  .string()
  .transform((value, ctx): WeeklyHours => {
    try {
      const parsed = z
        .record(z.string(), z.array(range).max(4))
        .parse(JSON.parse(value));
      const hours = {} as WeeklyHours;
      for (const d of WEEKDAYS) hours[d] = parsed[d] ?? [];
      return hours;
    } catch {
      ctx.addIssue({
        code: "custom",
        message: "We couldn't read those hours. Reload the page and try again.",
      });
      return z.NEVER;
    }
  })
  .superRefine((hours, ctx) => {
    for (const problem of validateWeeklyHours(hours)) {
      ctx.addIssue({ code: "custom", message: problem.message });
    }
    if (!isOpenAnyDay(hours)) {
      ctx.addIssue({
        code: "custom",
        message: "Open at least one day so customers can book.",
      });
    }
  });

export const DURATION_OPTIONS = [
  15, 20, 30, 45, 60, 75, 90, 120, 150, 180, 240,
];

const naira = (message: string) =>
  z
    .string()
    .trim()
    .transform((value, ctx) => {
      if (value === "") return 0;
      const kobo = parseNaira(value);
      if (kobo === null) {
        ctx.addIssue({ code: "custom", message });
        return z.NEVER;
      }
      return kobo;
    });

export const serviceSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name the service, e.g. Silk press")
      .max(80, "Keep the name under 80 characters"),
    durationMin: z.coerce
      .number()
      .int()
      .min(5, "Choose how long it takes")
      .max(720, "Choose how long it takes"),
    priceKobo: naira("Enter a price in naira, like 15000 or 15,000"),
    depositKobo: naira(
      "Enter a deposit in naira, like 5000, or leave it empty",
    ),
  })
  .refine((s) => s.depositKobo <= s.priceKobo, {
    path: ["depositKobo"],
    message: "The deposit can't be more than the price.",
  });
