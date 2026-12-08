import { expect, test } from "@playwright/test";
import {
  button,
  expectAccessible,
  field,
  heading,
  onboardedOwner,
} from "./helpers";

// Walk-ins and phone bookings, added from the dashboard (plan M6).
test.skip(!process.env.DATABASE_URL, "DATABASE_URL is not set");

test("the owner adds a phone booking, without an email", async ({ page }) => {
  await onboardedOwner(page);
  await page.goto("/dashboard");
  // Shortcuts listen once the page's script has loaded; press until it has.
  await expect(async () => {
    await page.keyboard.press("n");
    await expect(heading(page, "New booking")).toBeVisible({ timeout: 2000 });
  }).toPass();

  await page.getByRole("link", { name: /^Silk press/ }).click();
  // Ada is the only one who does it, so she's chosen; so is the first free day.
  await expect(page.getByRole("link", { name: "Ada Okafor" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const times = page.getByRole("radio", { name: /^\d{2}:\d{2}$/ });
  await expect(times.first()).toBeVisible();
  await expectAccessible(page);

  // Nothing chosen yet: it says what's missing.
  await button(page, "Add booking").click();
  await expect(page.getByText("Choose a time")).toBeVisible();
  await expect(page.getByText("Enter their name")).toBeVisible();

  const time = (await times.first().getAttribute("value"))!;
  const label = (await times.first().locator("..").textContent())!.trim();
  const formUrl = page.url();
  // People click the visible pill, which is the radio's label.
  await page.locator("label").filter({ hasText: label }).first().click();
  await expect(times.first()).toBeChecked();
  await page
    .locator("label")
    .filter({ has: page.getByRole("radio", { name: "Phone call" }) })
    .click();
  await expect(page.getByRole("radio", { name: "Phone call" })).toBeChecked();
  await field(page, "Their name").fill("Bisi Ojo");
  await field(page, "Phone").fill("0803 555 0101");
  await button(page, "Add booking").click();

  // It opens on that day, with its details.
  const panel = page.getByRole("dialog", { name: "Bisi Ojo" });
  await expect(panel).toBeVisible();
  await expect(
    panel.getByText("Phone booking, added by Ada Okafor"),
  ).toBeVisible();
  await expect(panel.getByText("₦25,000, paid there")).toBeVisible();
  await expect(panel.getByText("Email", { exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(
    page
      .getByRole("region", { name: "Ada Okafor" })
      .getByRole("link", { name: /Bisi Ojo/ }),
  ).toContainText(`${label}–`);

  // That time isn't offered again.
  await page.goto(formUrl);
  await expect(times.first()).toBeVisible();
  await expect(page.locator(`input[value="${time}"]`)).toHaveCount(0);
});
