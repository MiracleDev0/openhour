import { describe, expect, it } from "vitest";
import { formatNaira, parseNaira } from "./money";

describe("formatNaira", () => {
  it.each([
    [0, "₦0"],
    [50_00, "₦50"],
    [212_500_00, "₦212,500"],
    [1_250_50, "₦1,250.50"],
    [5, "₦0.05"],
    [-15_000_00, "−₦15,000"],
  ])("formats %i kobo as %s", (kobo, expected) => {
    expect(formatNaira(kobo)).toBe(expected);
  });

  it("rejects fractional kobo", () => {
    expect(() => formatNaira(10.5)).toThrow(RangeError);
  });
});

describe("parseNaira", () => {
  it.each([
    ["12500", 1_250_000],
    ["12,500", 1_250_000],
    ["₦12,500", 1_250_000],
    [" 12500.5 ", 1_250_050],
    ["0.05", 5],
  ])("parses %j", (input, expected) => {
    expect(parseNaira(input)).toBe(expected);
  });

  it.each(["", "abc", "12.505", "-100", "1e5", "₦"])(
    "returns null for %j",
    (input) => {
      expect(parseNaira(input)).toBeNull();
    },
  );

  it("round-trips with formatNaira", () => {
    expect(parseNaira(formatNaira(987_654_32))).toBe(987_654_32);
  });
});
