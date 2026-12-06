import { describe, expect, it } from "vitest";
import { fieldErrors, safeNext, signUpSchema } from "./schema";

describe("signUpSchema", () => {
  it("normalises email and accepts a valid sign-up", () => {
    const parsed = signUpSchema.parse({
      name: " Tola ",
      email: " Tola@Example.COM ",
      password: "longenough",
    });
    expect(parsed).toEqual({
      name: "Tola",
      email: "tola@example.com",
      password: "longenough",
    });
  });

  it("explains how to fix each field", () => {
    const result = signUpSchema.safeParse({
      name: "",
      email: "tola",
      password: "short",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrors(result.error)).toEqual({
        name: "Enter your name",
        email: "Enter an email address like name@example.com",
        password: "Use at least 8 characters",
      });
    }
  });
});

describe("safeNext", () => {
  it.each([
    ["/dashboard/settings", "/dashboard/settings"],
    ["//evil.example", "/dashboard"],
    ["/\\evil.example", "/dashboard"],
    ["https://evil.example", "/dashboard"],
    [undefined, "/dashboard"],
  ])("%j -> %j", (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });
});
