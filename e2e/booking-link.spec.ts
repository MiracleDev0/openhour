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

// An owner changes their booking link; old links keep working.
test.skip(!process.env.DATABASE_URL, "DATABASE_URL is not set");

test("changing the booking link keeps old links working", async ({
  page,
  browser,
}) => {
  const { slug, businessName } = await onboardedOwner(page);

  // A customer books on the old link.
  const customer = await customerPage(browser);
  await customer.goto(`/${slug}`);
  await customer.getByRole("link", { name: "Book Silk press" }).click();
  await customer
    .locator('a[href*="/details?"]')
    .filter({ visible: true })
    .first()
    .click();
  const oldDetails = customer.url();
  await fillDetails(customer, "Tolu Bello");
  await button(customer, "Confirm booking").click();
  await expect(heading(customer, "You're booked, Tolu.")).toBeVisible();
  const oldBooking = customer.url();

  // The owner changes it.
  await page.goto("/dashboard/settings");
  const link = field(page, "Booking link");
  await expect(link).toHaveValue(slug);
  await link.fill("dashboard");
  await button(page, "Save link").click();
  await expect(
    page.getByText("That link is used by OpenHour itself"),
  ).toBeVisible();
  const fresh = `${slug}-lekki`;
  await link.fill(`${slug} Lekki`);
  await button(page, "Save link").click();
  await expect(page.getByText(/Old links that send people here/)).toContainText(
    `/${slug}`,
  );
  await expect(link).toHaveValue(fresh);
  await expectAccessible(page);

  // The old links land on the same pages at the new address.
  await customer.goto(`/${slug}`);
  await expect(customer).toHaveURL(new RegExp(`/${fresh}$`));
  await expect(heading(customer, businessName)).toBeVisible();

  await customer.goto(oldBooking);
  await expect(customer).toHaveURL(
    oldBooking.replace(`/${slug}/`, `/${fresh}/`),
  );
  await expect(heading(customer, "You're booked, Tolu.")).toBeVisible();

  // A time chosen on the old link, query and all.
  await customer.goto(oldDetails);
  await expect(customer).toHaveURL(
    oldDetails.replace(`/${slug}/`, `/${fresh}/`),
  );
  await customer.context().close();

  // Another business can't take the old link.
  const rivalContext = await browser.newContext();
  const rival = await rivalContext.newPage();
  await onboardedOwner(rival);
  await rival.goto("/dashboard/settings");
  await field(rival, "Booking link").fill(slug);
  await button(rival, "Save link").click();
  await expect(rival.getByText(/That link is taken/)).toBeVisible();
  await rivalContext.close();
});

test("the owner copies the link and downloads a QR code to print", async ({
  page,
}) => {
  const { slug } = await onboardedOwner(page);

  // On Today, whatever the day looks like.
  await page.goto("/dashboard");
  const today = page.getByRole("main");
  await expect(today.getByText(`/${slug}`, { exact: false })).toBeVisible();
  await expect(today.getByRole("button", { name: "Copy link" })).toHaveCount(1);

  // In Settings, with a QR code that opens the link.
  await page.goto("/dashboard/settings");
  const qr = page.getByRole("img", { name: /^QR code that opens / });
  await expect(qr).toBeVisible();
  expect(
    await qr.evaluate((img: HTMLImageElement) => img.naturalWidth),
  ).toBeGreaterThan(500);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download QR code" }).click();
  expect((await download).suggestedFilename()).toBe(`${slug}-booking-qr.png`);
  await expectAccessible(page);

  // Not for anyone signed out.
  const res = await page.request.fetch("/dashboard/settings/qr", {
    headers: { cookie: "" },
    maxRedirects: 0,
  });
  expect(res.status()).not.toBe(200);
});
