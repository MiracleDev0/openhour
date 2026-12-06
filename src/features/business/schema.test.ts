import { describe, expect, it } from "vitest";
import { defaultWeeklyHours } from "@/core/hours";
import { fieldErrors } from "@/features/auth/schema";
import {
  businessDetailsSchema,
  businessProfileSchema,
  policiesSchema,
  serviceEditorSchema,
  serviceSchema,
  staffSchema,
  timeOffSchema,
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

describe("serviceEditorSchema", () => {
  const base = {
    name: "Braids",
    description: "",
    durationMin: "120",
    priceKobo: "40,000",
    depositKobo: "",
    bufferBeforeMin: "0",
    bufferAfterMin: "15",
    active: "on",
    staffIds: "a,b,a",
  };

  it("parses buffers, the visibility tick and a de-duplicated staff list", () => {
    expect(serviceEditorSchema.parse(base)).toMatchObject({
      description: null,
      priceKobo: 4_000_000,
      depositKobo: 0,
      bufferAfterMin: 15,
      active: true,
      staffIds: ["a", "b"],
    });
  });

  it("needs someone to do a service customers can see", () => {
    const result = serviceEditorSchema.safeParse({ ...base, staffIds: "" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrors(result.error).staffIds).toMatch(/Choose who does/);
    }
  });

  it("allows a hidden service with nobody assigned", () => {
    expect(
      serviceEditorSchema.safeParse({ ...base, staffIds: "", active: "" })
        .success,
    ).toBe(true);
  });

  it("rejects a buffer that isn't offered", () => {
    expect(
      serviceEditorSchema.safeParse({ ...base, bufferAfterMin: "7" }).success,
    ).toBe(false);
  });
});

describe("staffSchema", () => {
  it("needs a name", () => {
    const result = staffSchema.safeParse({
      displayName: " ",
      active: "on",
      serviceIds: "",
    });
    expect(result.success).toBe(false);
  });
});

describe("timeOffSchema", () => {
  const schema = timeOffSchema("2027-01-10");

  it("accepts a range starting today", () => {
    expect(
      schema.parse({ from: "2027-01-10", to: "2027-01-12", reason: "" }),
    ).toEqual({ from: "2027-01-10", to: "2027-01-12", reason: null });
  });

  it("explains dates in the past or the wrong way round", () => {
    const past = schema.safeParse({
      from: "2027-01-09",
      to: "2027-01-09",
      reason: "",
    });
    expect(past.success).toBe(false);
    if (!past.success)
      expect(fieldErrors(past.error).from).toBe(
        "Choose today or a later date.",
      );

    const backwards = schema.safeParse({
      from: "2027-01-12",
      to: "2027-01-11",
      reason: "",
    });
    expect(backwards.success).toBe(false);
    if (!backwards.success)
      expect(fieldErrors(backwards.error).to).toBe(
        "The last day can't be before the first day.",
      );
  });

  it("limits one entry to a year", () => {
    expect(
      schema.safeParse({ from: "2027-01-10", to: "2028-02-01", reason: "" })
        .success,
    ).toBe(false);
  });
});

describe("policiesSchema", () => {
  it("accepts options from the lists and rejects others", () => {
    expect(
      policiesSchema.parse({
        minNoticeMin: "120",
        maxAdvanceDays: "60",
        cancelWindowHours: "24",
        slotIntervalMin: "15",
      }),
    ).toEqual({
      minNoticeMin: 120,
      maxAdvanceDays: 60,
      cancelWindowHours: 24,
      slotIntervalMin: 15,
    });
    expect(
      policiesSchema.safeParse({
        minNoticeMin: "121",
        maxAdvanceDays: "60",
        cancelWindowHours: "24",
        slotIntervalMin: "15",
      }).success,
    ).toBe(false);
  });
});

describe("businessProfileSchema", () => {
  it("turns empty optional fields into null", () => {
    expect(
      businessProfileSchema.parse({
        name: "Ifeoma Hair",
        timezone: "Africa/Lagos",
        phone: "",
        address: " ",
        about: "",
      }),
    ).toEqual({
      name: "Ifeoma Hair",
      timezone: "Africa/Lagos",
      phone: null,
      address: null,
      about: null,
    });
  });
});
