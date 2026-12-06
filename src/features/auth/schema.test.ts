import { describe, expect, it } from "vitest";
import { fieldErrors, safeNext, signUpSchema } from "./schema";

const valid = {
  name: " Tola ",
  email: " Tola@Example.COM ",
  password: "longenough",
  confirmPassword: "longenough",
};

describe("signUpSchema", () => {
  it("normalises the input and drops the confirmation", () => {
    expect(signUpSchema.parse(valid)).toEqual({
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
      confirmPassword: "",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrors(result.error)).toEqual({
        name: "Enter your name",
        email: "Enter an email address like name@example.com",
        password: "Use at least 8 characters",
        confirmPassword: "Type your password again",
      });
    }
  });

  it("rejects passwords that don't match", () => {
    const result = signUpSchema.safeParse({
      ...valid,
      confirmPassword: "longenough!",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrors(result.error)).toEqual({
        confirmPassword:
          "The passwords don't match. Type the same password in both boxes.",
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
