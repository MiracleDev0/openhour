import { expect, test } from "@playwright/test";
import {
  button,
  customerPage,
  expectAccessible,
  field,
  fillDetails,
  heading,
  listRow,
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

  // It's kept, with the reason, under Bookings › Cancelled.
  await page.keyboard.press("b");
  await expect(heading(page, "Bookings")).toBeVisible();
  await page.getByRole("link", { name: "Cancelled", exact: true }).click();
  const row = listRow(page, /Tolu Bello/);
  await expect(row).toContainText("Stylist is ill");
  await expect(row).toContainText("Ada Okafor");
  await expectAccessible(page);

  // The customer's record counts it.
  await page.goto("/dashboard/customers");
  const customerRow = listRow(page, /Tolu Bello/);
  await expect(customerRow.locator('[data-col="cancelled"]')).toHaveText("1");

  // Search is by name; emptying the box brings everyone back.
  const search = page.getByRole("searchbox", { name: "Search by name" });
  await search.fill("nobody");
  await search.press("Enter");
  await expect(page).toHaveURL(/q=nobody/);
  await expect(customerRow).toHaveCount(0);
  await search.fill("");
  await expect(page).not.toHaveURL(/q=/);
  await expect(customerRow).toBeVisible();

  await customerRow.getByRole("link", { name: "Tolu Bello" }).click();
  await expect(heading(page, "Tolu Bello")).toBeVisible();
  await expect(
    page
      .getByText("0 visits · 0 no-shows · 1 cancelled")
      // The customer list it came from stays in the page, hidden.
      .filter({ visible: true }),
  ).toBeVisible();
  await expectAccessible(page);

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
  await expect(help.getByText("Previous day or week")).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press("Escape");
  await expect(help).toHaveCount(0);
});

test("the week view shows a person's bookings, a week at a time", async ({
  page,
  browser,
}) => {
  const { slug } = await onboardedOwner(page);
  const customer = await customerPage(browser);
  await customer.goto(`/${slug}`);
  await customer.getByRole("link", { name: "Book Silk press" }).click();
  const firstTime = customer
    .locator('a[href*="/details?"]')
    .filter({ visible: true })
    .first();
  const start = new URL(
    (await firstTime.getAttribute("href"))!,
    "http://x",
  ).searchParams.get("start")!;
  await firstTime.click();
  await fillDetails(customer, "Amaka Obi");
  await button(customer, "Confirm booking").click();
  await expect(heading(customer, "You're booked, Amaka.")).toBeVisible();
  await customer.context().close();

  await page.goto(`/dashboard/calendar?week=${lagosDay(start)}`);
  const longDay = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Africa/Lagos",
  }).format(new Date(start));
  const column = page
    .getByRole("region", { name: "Week diary" })
    .getByRole("region", { name: longDay });
  await expect(column.getByRole("link", { name: /Amaka Obi/ })).toBeVisible();
  await expect(page.getByText(/Ada Okafor · 1 booked/)).toBeVisible();
  await expectAccessible(page);

  // Opening it shows the same panel as the day view.
  await column.getByRole("link", { name: /Amaka Obi/ }).click();
  const panel = page.getByRole("dialog", { name: "Amaka Obi" });
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page).not.toHaveURL(/booking=/);

  // J moves a week on; nothing booked there.
  await page.keyboard.press("j");
  await expect(page.getByText(/Ada Okafor · 0 booked/)).toBeVisible();
});
