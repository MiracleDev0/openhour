import { describe, expect, it } from "vitest";
import { defaultWeeklyHours } from "@/core/hours";
import { fieldErrors } from "@/features/auth/schema";
import {
  businessDetailsSchema,
  serviceSchema,
  weeklyHoursSchema,
} from "./schema";

describe("businessDetailsSchema", () => {
  it("accepts a business with no phone", () => {
    expect(
      businessDetailsSchema.parse({
        name: " Ìfẹ́ Hair Studio ",
        timezone: "Africa/Lagos",
        phone: "",
      }),
    ).toEqual({
      name: "Ìfẹ́ Hair Studio",
      timezone: "Africa/Lagos",
      phone: null,
    });
  });

  it("explains each problem", () => {
    const result = businessDetailsSchema.safeParse({
      name: "I",
      timezone: "Lagos",
      phone: "call me",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrors(result.error)).toEqual({
        name: "Enter your business name",
        timezone: "Choose your time zone from the list",
        phone: "Enter a phone number like 0803 123 4567, or leave it empty",
      });
    }
  });
});

describe("weeklyHoursSchema", () => {
  it("reads hours sent as JSON", () => {
    const hours = defaultWeeklyHours();
    expect(weeklyHoursSchema.parse(JSON.stringify(hours))).toEqual(hours);
  });

  it("passes on the hours' own problems", () => {
    const hours = defaultWeeklyHours();
    hours[2] = [{ start: 1080, end: 540 }];
    const result = weeklyHoursSchema.safeParse(JSON.stringify(hours));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toMatch(/^Tuesday: closing time/);
    }
  });

  it("requires at least one open day", () => {
    const result = weeklyHoursSchema.safeParse(JSON.stringify({}));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe(
        "Open at least one day so customers can book.",
      );
    }
  });

  it("rejects input that isn't hours", () => {
    expect(weeklyHoursSchema.safeParse("not json").success).toBe(false);
    expect(weeklyHoursSchema.safeParse('{"1":"nine to six"}').success).toBe(
      false,
    );
  });
});

describe("serviceSchema", () => {
  it("turns naira into kobo, with no deposit by default", () => {
    expect(
      serviceSchema.parse({
        name: "Silk press",
        durationMin: "60",
        priceKobo: "25,000",
        depositKobo: "",
      }),
    ).toEqual({
      name: "Silk press",
      durationMin: 60,
      priceKobo: 2_500_000,
      depositKobo: 0,
    });
  });

  it("won't take a deposit above the price", () => {
    const result = serviceSchema.safeParse({
      name: "Trim",
      durationMin: "30",
      priceKobo: "5000",
      depositKobo: "8000",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrors(result.error)).toEqual({
        depositKobo: "The deposit can't be more than the price.",
      });
    }
  });

  it("explains a price it can't read", () => {
    const result = serviceSchema.safeParse({
      name: "Trim",
      durationMin: "30",
      priceKobo: "five thousand",
      depositKobo: "",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrors(result.error).priceKobo).toBe(
        "Enter a price in naira, like 15000 or 15,000",
      );
    }
  });
});
