import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  button,
  expectAccessible,
  field,
  heading,
  onboardedOwner,
} from "./helpers";

test.skip(!process.env.DATABASE_URL, "DATABASE_URL is not set");

/** A customer in their own browser (same phone or desktop setup), with no account. */
async function customerPage(browser: Browser) {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } =
    test.info().project.use;
  const context = await browser.newContext({
    viewport,
    userAgent,
    deviceScaleFactor,
    isMobile,
    hasTouch,
  });
  return context.newPage();
}

async function fillDetails(page: Page, name: string) {
  await field(page, "Your name").fill(name);
  await field(page, "Email").fill(
    `${name.toLowerCase().replace(/\W+/g, ".")}@example.com`,
  );
  await field(page, "Phone").fill("0803 123 4567");
}

test("a customer books a free service and the owner sees it", async ({
  page,
  browser,
}) => {
  const { slug, businessName } = await onboardedOwner(page);
  const customer = await customerPage(browser);

  // Step 1: choose a service.
  await customer.goto(`/${slug}`);
  await expect(heading(customer, businessName)).toBeVisible();
  await customer.getByRole("link", { name: "Book Silk press" }).click();

  // Step 2: pick a time. The first day with free times is already chosen.
  await expect(heading(customer, "Silk press")).toBeVisible();
  await expect(customer.getByText("Step 2 of 3 · Pick a time")).toBeVisible();
  await expect(customer.getByText("Times are in Lagos time.")).toBeVisible();
  await expectAccessible(customer);
  const firstTime = customer
    .locator('a[href*="/details?"]')
    .filter({ visible: true })
    .first();
  await expect(firstTime).toBeVisible();
  const timeLabel = (await firstTime.textContent())!.trim();
  await firstTime.click();

  // Step 3: details. Errors say how to fix them.
  await expect(heading(customer, "Your details")).toBeVisible();
  await expect(
    customer.getByRole("definition").filter({ hasText: `${timeLabel}–` }),
  ).toBeVisible();
  await expectAccessible(customer);
  await button(customer, "Confirm booking").click();
  await expect(customer.getByText("Enter your name")).toBeVisible();
  await expect(
    customer.getByText("Enter a phone number like 0803 123 4567"),
  ).toBeVisible();

  await fillDetails(customer, "Tolu Bello");
  await button(customer, "Confirm booking").click();

  // Confirmation.
  await expect(customer).toHaveURL(new RegExp(`/${slug}/booked/[\\w-]+$`));
  await expect(heading(customer, "You're booked, Tolu.")).toBeVisible();
  await expect(
    customer.getByRole("definition").filter({ hasText: "Silk press" }),
  ).toBeVisible();
  await expect(
    customer.getByRole("definition").filter({ hasText: `${timeLabel}–` }),
  ).toBeVisible();
  await expect(
    customer.getByRole("definition").filter({ hasText: "Ada Okafor" }),
  ).toBeVisible();
  await expectAccessible(customer);

  // Going back to the same time: it's gone, and nearby times are offered.
  await customer.goBack();
  await customer.reload();
  await expect(customer.getByText("isn't free any more")).toBeVisible();
  await expect(
    customer.getByRole("link", { name: /\d{2}:\d{2}$/ }).first(),
  ).toBeVisible();

  // The owner sees it on the dashboard.
  await page.goto("/dashboard");
  await expect(page.getByRole("main").getByText("Tolu Bello")).toBeVisible();
  await customer.context().close();
});

test("when two people pick the same time, the second is offered others", async ({
  page,
  browser,
}) => {
  const { slug } = await onboardedOwner(page);
  const first = await customerPage(browser);
  const second = await customerPage(browser);

  await first.goto(`/${slug}`);
  await first.getByRole("link", { name: "Book Silk press" }).click();
  await first
    .locator('a[href*="/details?"]')
    .filter({ visible: true })
    .first()
    .click();
  await expect(heading(first, "Your details")).toBeVisible();

  // Both open the same time before either confirms.
  await second.goto(first.url());
  await expect(heading(second, "Your details")).toBeVisible();

  await fillDetails(first, "Amaka Obi");
  await button(first, "Confirm booking").click();
  await expect(heading(first, "You're booked, Amaka.")).toBeVisible();

  await fillDetails(second, "Bayo Ade");
  await button(second, "Confirm booking").click();
  await expect(
    second.getByText(/Someone just booked \d{2}:\d{2}/),
  ).toBeVisible();
  await expect(
    second.getByRole("alert").getByRole("link").first(),
  ).toBeVisible();

  await first.context().close();
  await second.context().close();
});

test("services that need a deposit can't be booked online yet", async ({
  page,
  browser,
}) => {
  const { slug } = await onboardedOwner(page);
  await page.goto("/dashboard/services/new");
  await field(page, "Service").fill("Bridal styling");
  await field(page, "Price (₦)").fill("100000");
  await field(page, "Deposit (₦, optional)").fill("20000");
  await button(page, "Add service").click();
  await expect(page).toHaveURL(/\/dashboard\/services$/);

  const customer = await customerPage(browser);
  await customer.goto(`/${slug}`);
  await expect(customer.getByText("Bridal styling")).toBeVisible();
  await expect(
    customer.getByRole("link", { name: "Book Bridal styling" }),
  ).toHaveCount(0);
  await expect(customer.getByText("Online payment opens soon")).toBeVisible();
  await customer.context().close();
});
