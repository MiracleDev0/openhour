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

const serviceFields = {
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
  depositKobo: naira("Enter a deposit in naira, like 5000, or leave it empty"),
};

const depositWithinPrice = {
  check: (s: { priceKobo: number; depositKobo: number }) =>
    s.depositKobo <= s.priceKobo,
  params: {
    path: ["depositKobo"],
    message: "The deposit can't be more than the price.",
  },
};

/** Onboarding's first service: the essentials only. */
export const serviceSchema = z
  .object(serviceFields)
  .refine(depositWithinPrice.check, depositWithinPrice.params);

/** Minutes kept free before or after an appointment. */
export const BUFFER_OPTIONS = [0, 5, 10, 15, 20, 30, 45, 60];

const oneOf = (options: readonly number[], message: string) =>
  z.coerce.number().refine((n) => options.includes(n), message);

/** The full service editor. `staffIds` arrive as one comma-separated field. */
export const serviceEditorSchema = z
  .object({
    ...serviceFields,
    description: z
      .string()
      .trim()
      .max(500, "Keep the description under 500 characters")
      .transform((v) => v || null),
    bufferBeforeMin: oneOf(BUFFER_OPTIONS, "Choose a time from the list"),
    bufferAfterMin: oneOf(BUFFER_OPTIONS, "Choose a time from the list"),
    active: z.string().transform((v) => v === "on"),
    staffIds: z
      .string()
      .transform((v) => [...new Set(v.split(",").filter(Boolean))]),
  })
  .refine(depositWithinPrice.check, depositWithinPrice.params)
  .refine((s) => !s.active || s.staffIds.length > 0, {
    path: ["staffIds"],
    message: "Choose who does this service, or hide it from your booking page.",
  });

export const staffSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Enter their name as customers should see it")
    .max(60, "Keep the name under 60 characters"),
  active: z.string().transform((v) => v === "on"),
  serviceIds: z
    .string()
    .transform((v) => [...new Set(v.split(",").filter(Boolean))]),
});

const plainDate = (message: string) =>
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, message);

/** Whole days off, both dates included. `today` is in the business's zone. */
export const timeOffSchema = (today: string) =>
  z
    .object({
      from: plainDate("Choose the first day off"),
      to: plainDate("Choose the last day off"),
      reason: z
        .string()
        .trim()
        .max(80, "Keep the note under 80 characters")
        .transform((v) => v || null),
    })
    .refine((t) => t.from >= today, {
      path: ["from"],
      message: "Choose today or a later date.",
    })
    .refine((t) => t.to >= t.from, {
      path: ["to"],
      message: "The last day can't be before the first day.",
    })
    .refine(
      (t) => Date.parse(t.to) - Date.parse(t.from) <= 365 * 24 * 60 * 60 * 1000,
      { path: ["to"], message: "Add time off a year or less at a time." },
    );

type Option = readonly [value: number, label: string];

export const NOTICE_OPTIONS: Option[] = [
  [0, "Right up to the start time"],
  [30, "At least 30 minutes ahead"],
  [60, "At least 1 hour ahead"],
  [120, "At least 2 hours ahead"],
  [240, "At least 4 hours ahead"],
  [720, "At least 12 hours ahead"],
  [1440, "At least 1 day ahead"],
  [2880, "At least 2 days ahead"],
  [10080, "At least 1 week ahead"],
];

export const ADVANCE_OPTIONS: Option[] = [
  [7, "Up to 1 week ahead"],
  [14, "Up to 2 weeks ahead"],
  [30, "Up to 1 month ahead"],
  [60, "Up to 2 months ahead"],
  [90, "Up to 3 months ahead"],
  [180, "Up to 6 months ahead"],
  [365, "Up to 1 year ahead"],
];

export const CANCEL_OPTIONS: Option[] = [
  [0, "Any time before it starts"],
  [2, "Up to 2 hours before"],
  [6, "Up to 6 hours before"],
  [12, "Up to 12 hours before"],
  [24, "Up to 24 hours before"],
  [48, "Up to 2 days before"],
  [72, "Up to 3 days before"],
  [168, "Up to 1 week before"],
];

export const INTERVAL_OPTIONS: Option[] = [
  [5, "Every 5 minutes"],
  [10, "Every 10 minutes"],
  [15, "Every 15 minutes"],
  [20, "Every 20 minutes"],
  [30, "Every 30 minutes"],
  [60, "On the hour"],
];

const values = (options: Option[]) => options.map(([v]) => v);

export const policiesSchema = z.object({
  minNoticeMin: oneOf(values(NOTICE_OPTIONS), "Choose an option from the list"),
  maxAdvanceDays: oneOf(
    values(ADVANCE_OPTIONS),
    "Choose an option from the list",
  ),
  cancelWindowHours: oneOf(
    values(CANCEL_OPTIONS),
    "Choose an option from the list",
  ),
  slotIntervalMin: oneOf(
    values(INTERVAL_OPTIONS),
    "Choose an option from the list",
  ),
});

/** Business details editable after onboarding. The link (slug) never changes. */
export const businessProfileSchema = businessDetailsSchema.extend({
  address: z
    .string()
    .trim()
    .max(200, "Keep the address under 200 characters")
    .transform((v) => v || null),
  about: z
    .string()
    .trim()
    .max(500, "Keep this under 500 characters")
    .transform((v) => v || null),
});
