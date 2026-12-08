import { expect, test } from "@playwright/test";
import {
  button,
  customerPage,
  expectAccessible,
  field,
  fillDetails,
  heading,
  onboardedOwner,
} from "./helpers";

test.skip(!process.env.DATABASE_URL, "DATABASE_URL is not set");

const lagosDay = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(
    new Date(iso),
  );

test("the owner opens a booking from the diary and cancels it", async ({
  page,
  browser,
}) => {
  const { slug } = await onboardedOwner(page);

  // A customer books the first free time.
  const customer = await customerPage(browser);
  await customer.goto(`/${slug}`);
  await customer.getByRole("link", { name: "Book Silk press" }).click();
  const firstTime = customer
    .locator('a[href*="/details?"]')
    .filter({ visible: true })
    .first();
  const href = (await firstTime.getAttribute("href"))!;
  const start = new URL(href, "http://x").searchParams.get("start")!;
  const time = (await firstTime.textContent())!.trim();
  await firstTime.click();
  await fillDetails(customer, "Tolu Bello");
  await button(customer, "Confirm booking").click();
  await expect(heading(customer, "You're booked, Tolu.")).toBeVisible();
  const bookedUrl = customer.url();

  // The owner finds it on that day, in Ada's column.
  const day = lagosDay(start);
  await page.goto(`/dashboard?day=${day}`);
  const diary = page.getByRole("region", { name: "Day diary" });
  const column = diary.getByRole("region", { name: "Ada Okafor" });
  const block = column.getByRole("link", { name: /Tolu Bello/ });
  await expect(block).toContainText(`${time}–`);
  await expect(page.getByText(/1 booked · ₦25,000 expected/)).toBeVisible();
  await expectAccessible(page);

  // Its panel has the details and history.
  await block.click();
  const panel = page.getByRole("dialog", { name: "Tolu Bello" });
  await expect(panel).toBeVisible();
  await expect(page).toHaveURL(/booking=/);
  await expect(panel.getByText("₦25,000, paid there")).toBeVisible();
  await expect(panel.getByText("Booked online")).toBeVisible();
  await expect(
    panel.getByText(
      "You can mark it completed or a no-show once it has started.",
    ),
  ).toBeVisible();
  await expectAccessible(page);

  // Cancelling asks why, and says there's nothing to refund.
  await panel.getByRole("button", { name: "Cancel booking…" }).click();
  await expect(
    panel.getByText("No deposit was paid, so there's nothing to refund."),
  ).toBeVisible();
  await panel
    .getByRole("button", { name: "Cancel booking", exact: true })
    .click();
  await expect(panel.getByText("Say why, so the customer knows")).toBeVisible();
  await field(page, "Why are you cancelling?").fill("Stylist is ill");
  await panel
    .getByRole("button", { name: "Cancel booking", exact: true })
    .click();

  await expect(panel.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(
    panel.getByText("Cancelled by Ada Okafor: Stylist is ill"),
  ).toBeVisible();
  await expect(
    panel.getByRole("button", { name: "Cancel booking…" }),
  ).toHaveCount(0);

  // Closing the panel: the time is free again on the diary.
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/booking=/);
  await expect(column.getByRole("link")).toHaveCount(0);
  await expect(
    page.getByText(/^No bookings (today|on this day)\.$/),
  ).toBeVisible();

  // The customer's page says so.
  await customer.goto(bookedUrl);
  await expect(heading(customer, "This booking was cancelled.")).toBeVisible();
  await customer.context().close();
});

test("keyboard shortcuts move between days", async ({ page }) => {
  await onboardedOwner(page);
  await page.goto("/dashboard");
  const title = await heading(page, /\w+ \d+ \w+/).textContent();

  await page.keyboard.press("j");
  await expect(page).toHaveURL(/day=\d{4}-\d{2}-\d{2}/);
  await expect(heading(page, title!)).toHaveCount(0);

  await page.keyboard.press("t");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(heading(page, title!)).toBeVisible();

  await page.keyboard.press("k");
  await expect(page).toHaveURL(/day=/);

  await page.keyboard.press("?");
  const help = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(help.getByText("Previous day")).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press("Escape");
  await expect(help).toHaveCount(0);
});
