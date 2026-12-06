// Guards the colour tokens: every text/background pairing the UI uses must meet
// WCAG AA (4.5:1 for normal text). Reads the real values from globals.css.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(
  new URL("../src/app/globals.css", import.meta.url),
  "utf8",
);
const token = (name: string) => {
  const match = css.match(
    new RegExp(String.raw`--color-${name}:\s*(#[0-9a-f]{6})`, "i"),
  );
  if (!match) throw new Error(`token --color-${name} not found`);
  return match[1];
};

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// [text, background] pairs used for normal-size text.
const pairs: [string, string][] = [
  ["ink", "paper"],
  ["ink", "surface"],
  ["ink-2", "paper"],
  ["ink-2", "surface"],
  ["ink-2", "rule-2"],
  ["paper", "ink"],
  ["ledger", "ledger-tint"],
  ["ledger", "surface"],
  ["held", "held-tint"],
  ["held", "surface"],
  ["clay", "clay-tint"],
  ["clay", "surface"],
  ["clay", "paper"],
  ["white", "clay"],
];

describe("colour tokens meet WCAG AA for text", () => {
  it.each(pairs)("%s on %s", (fg, bg) => {
    expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it("ink-3 is documented as below AA, so it must not be used for essential text", () => {
    expect(contrast(token("ink-3"), token("paper"))).toBeLessThan(4.5);
  });
});
