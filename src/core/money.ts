// Money is stored and computed as whole kobo (integers). 100 kobo = ₦1.

export type Kobo = number;

const grouping = new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 });
const groupingWithKobo = new Intl.NumberFormat("en-NG", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function assertKobo(amount: number): asserts amount is Kobo {
  if (!Number.isSafeInteger(amount)) {
    throw new RangeError(`Expected a whole number of kobo, got ${amount}`);
  }
}

/** "₦212,500" for whole naira, "₦1,250.50" when there are kobo. */
export function formatNaira(amount: Kobo): string {
  assertKobo(amount);
  const sign = amount < 0 ? "−" : "";
  const abs = Math.abs(amount);
  const body =
    abs % 100 === 0
      ? grouping.format(abs / 100)
      : groupingWithKobo.format(abs / 100);
  return `${sign}₦${body}`;
}

/** Parses what an owner types in a price field ("12,500", "₦12500.5") into kobo. */
export function parseNaira(input: string): Kobo | null {
  const cleaned = input.trim().replace(/^₦/, "").replaceAll(",", "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [naira, fraction = ""] = cleaned.split(".");
  const kobo = Number(naira) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(kobo) ? kobo : null;
}
