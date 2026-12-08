import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";
import {
  button,
  customerPage,
  expectAccessible,
  field,
  fillDetails,
  heading,
  onboardedOwner,
} from "./helpers";

// Customers change their own bookings from the private link (plan M6).
test.skip(!process.env.DATABASE_URL, "DATABASE_URL is not set");
test.skip(!!process.env.E2E_BASE_URL, "Needs the local Paystack stand-in");

/** Sets the business's free-cancellation window, as the owner would in Settings. */
async function setWindow(slug: string, hours: number) {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  await pool.query(
    `update business set cancel_window_hours = $2
     where id = (select id from organization where slug = $1)`,
    [slug, hours],
  );
  await pool.end();
}

async function addDepositService(page: Page) {
  await page.goto("/dashboard/services/new");
  await field(page, "Service").fill("Bridal styling");
  await field(page, "Price (₦)").fill("100000");
  await field(page, "Deposit (₦, optional)").fill("20000");
  await button(page, "Add service").click();
  await expect(page).toHaveURL(/\/dashboard\/services$/);
}

/** Books the first free time and pays the deposit on the stand-in checkout. */
async function bookAndPay(customer: Page, slug: string, name: string) {
  await customer.goto(`/${slug}`);
  await customer.getByRole("link", { name: "Book Bridal styling" }).click();
  await customer
    .locator('a[href*="/details?"]')
    .filter({ visible: true })
    .first()
    .click();
  await fillDetails(customer, name);
  await button(customer, "Continue to payment").click();
  await button(customer, "Pay ₦20,000 deposit").click();
  await button(customer, "Pay ₦20,000").click();
  await expect(
    heading(customer, `You're booked, ${name.split(" ")[0]}.`),
  ).toBeVisible();
  return customer.url().split("?")[0];
}

test("outside the window, a customer moves their booking, then cancels with a full refund", async ({
  page,
  browser,
}) => {
  const { slug } = await onboardedOwner(page);
  await addDepositService(page);
  // Free changes until an hour before; bookings need two hours' notice.
  await setWindow(slug, 1);

  const customer = await customerPage(browser);
  const link = await bookAndPay(customer, slug, "Tolu Bello");
  const when = customer.getByRole("definition").filter({ hasText: /–/ });
  const before = await when.textContent();

  await expect(
    customer.getByText(/You can move or cancel this booking for free until/),
  ).toBeVisible();
  await expectAccessible(customer);

  // Move it.
  await customer.getByRole("link", { name: "Change time" }).click();
  await expect(heading(customer, "Pick a new time")).toBeVisible();
  await expectAccessible(customer);
  const choices = customer.getByRole("button", {
    name: /^Move to \d{2}:\d{2}$/,
  });
  await choices.last().click();
  await expect(heading(customer, "Your new time, Tolu.")).toBeVisible();
  await expect(when).not.toHaveText(before!);
  await expect(customer.getByText("₦20,000 deposit paid")).toBeVisible();

  // The owner sees the move in its history.
  await page.goto("/dashboard/bookings");
  await page.getByRole("link", { name: "Tolu Bello" }).click();
  const panel = page.getByRole("dialog", { name: "Tolu Bello" });
  await expect(
    panel.getByText("Moved to a new time by the customer"),
  ).toBeVisible();

  // Cancel it: free, and the deposit goes back.
  await customer.getByRole("button", { name: "Cancel booking…" }).click();
  await expect(
    customer.getByText(
      "It's free to cancel now: your ₦20,000 deposit will be refunded in full.",
    ),
  ).toBeVisible();
  await field(customer, "Anything the business should know? (optional)").fill(
    "Travelling that week",
  );
  await button(customer, "Yes, cancel it").click();
  await expect(heading(customer, "This booking was cancelled.")).toBeVisible();
  await expect(
    customer.getByText(/Your ₦20,000 deposit has been refunded/),
  ).toBeVisible();
  await expectAccessible(customer);

  // The link can't move it any more.
  await customer.goto(`${link}/change`);
  await expect(
    customer.getByText(/This booking can't be moved online/),
  ).toBeVisible();

  await page.goto("/dashboard/bookings?view=cancelled");
  const row = page.getByRole("row", { name: /Tolu Bello/ });
  await expect(row).toContainText("The customer");
  await expect(row).toContainText("Travelling that week");
  await customer.context().close();
});

test("inside the window, it can't be moved and cancelling keeps the deposit", async ({
  page,
  browser,
}) => {
  const { slug } = await onboardedOwner(page);
  await addDepositService(page);
  // 30 days: every bookable time is inside it.
  await setWindow(slug, 720);

  const customer = await customerPage(browser);
  const link = await bookAndPay(customer, slug, "Kemi Ade");
  await expect(customer.getByText(/Free changes ended at/)).toBeVisible();
  await expect(customer.getByRole("link", { name: "Change time" })).toHaveCount(
    0,
  );
  // Going to the change page directly doesn't help.
  await customer.goto(`${link}/change`);
  await expect(
    customer.getByText(
      /This booking can't be moved online this close to the appointment/,
    ),
  ).toBeVisible();
  await customer.goto(link);

  await customer.getByRole("button", { name: "Cancel booking…" }).click();
  await expect(
    customer.getByText(
      "It's less than 720 hours before your appointment, so your ₦20,000 deposit won't be refunded.",
    ),
  ).toBeVisible();
  await button(customer, "Yes, cancel it").click();
  await expect(heading(customer, "This booking was cancelled.")).toBeVisible();
  await expect(
    customer.getByText(/the ₦20,000 deposit isn't refunded/),
  ).toBeVisible();
  await customer.context().close();
});
