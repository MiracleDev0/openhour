import { describe, expect, it } from "vitest";
import { MAX_SLUG_LENGTH, nextFreeSlug, slugify } from "./slug";

describe("slugify", () => {
  it.each([
    ["Ìfẹ́ Hair Studio", "ife-hair-studio"],
    ["Ọlá & Ṣadé Barbers", "ola-and-sade-barbers"],
    ["  Kemi's   Nails!! ", "kemi-s-nails"],
    ["Lekki Physio — Phase 1", "lekki-physio-phase-1"],
    ["!!!", "business"],
  ])("%j → %j", (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });

  it("caps the length without a trailing dash", () => {
    const slug = slugify(
      "The Very Long Name Of A Hair And Beauty Studio In Lagos Island",
    );
    expect(slug.length).toBeLessThanOrEqual(MAX_SLUG_LENGTH);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("nextFreeSlug", () => {
  it("uses the base when it's free", () => {
    expect(nextFreeSlug("ife-hair-studio", new Set())).toBe("ife-hair-studio");
  });

  it("counts up past taken slugs", () => {
    expect(nextFreeSlug("ife", new Set(["ife", "ife-2"]))).toBe("ife-3");
  });

  it("never hands out the app's own paths", () => {
    expect(nextFreeSlug("dashboard", new Set())).toBe("dashboard-2");
    expect(nextFreeSlug("sign-in", new Set())).toBe("sign-in-2");
  });

  it("stays within the length limit when adding a suffix", () => {
    const base = "a".repeat(MAX_SLUG_LENGTH);
    const slug = nextFreeSlug(base, new Set([base]));
    expect(slug).toHaveLength(MAX_SLUG_LENGTH);
    expect(slug.endsWith("-2")).toBe(true);
  });
});
