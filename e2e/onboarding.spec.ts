import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const field = (page: Page, label: string) =>
  page.getByLabel(label, { exact: true }).filter({ visible: true });

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name }).filter({ visible: true });

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
    .analyze();
  expect(violations).toEqual([]);
}

test.skip(!process.env.DATABASE_URL, "DATABASE_URL is not set");

test("a new owner goes from sign-up to a bookable page", async ({ page }) => {
  const suffix = `${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
  const businessName = `Ifeoma Hair ${suffix}`;
  const slug = `ifeoma-hair-${suffix}`;
  const password = "correct horse battery";

  await page.goto("/sign-up");
  await field(page, "Your name").fill("Ifeoma Obi");
  await field(page, "Email").fill(`onboard-${suffix}@example.com`);
  await field(page, "Password").fill(password);
  await field(page, "Confirm password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();

  // Step 1: business details.
  await expect(heading(page, "Tell us about your business")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Enter your business name")).toBeVisible();
  await field(page, "Business name").fill(businessName);
  await expect(page.getByText(`/${slug}`)).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 2: hours. A closing time before opening is caught on the spot.
  await expect(page).toHaveURL(/\/onboarding\/hours$/);
  await expect(heading(page, "When are you open?")).toBeVisible();
  await expectAccessible(page);
  await field(page, "Tuesday closes").fill("08:00");
  await expect(
    page.getByText("Tuesday: closing time (08:00) must be after opening time"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  await field(page, "Tuesday closes").fill("18:00");
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 3: first service.
  await expect(page).toHaveURL(/\/onboarding\/service$/);
  await expect(heading(page, "Add your first service")).toBeVisible();
  await expectAccessible(page);
  await field(page, "Service").fill("Silk press");
  await field(page, "Price (₦)").fill("25,000");
  await field(page, "Deposit (₦, optional)").fill("30000");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByText("The deposit can't be more than the price."),
  ).toBeVisible();
  await field(page, "Deposit (₦, optional)").fill("5000");
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 4: share.
  await expect(page).toHaveURL(/\/onboarding\/share$/);
  await expect(heading(page, "You're ready for bookings")).toBeVisible();
  await expect(
    page.getByRole("main").getByText(new RegExp(`/${slug}$`)),
  ).toBeVisible();
  await expectAccessible(page);

  // Dashboard shows the setup, with no "finish setting up" nudge.
  await page.getByRole("link", { name: "Go to your dashboard" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const main = page.getByRole("main");
  await expect(main.getByText("No bookings yet.")).toBeVisible();
  await expect(
    main.getByText("Mon–Sat 09:00–18:00 · Sun closed"),
  ).toBeVisible();
  await expect(main.getByText("Silk press")).toBeVisible();
  await expect(main.getByText("Finish setting up")).toHaveCount(0);
  await expectAccessible(page);

  // Visiting onboarding again goes back to the dashboard.
  await page.goto("/onboarding");
  await expect(page).toHaveURL(/\/dashboard$/);

  // The public page works for anyone.
  await page.context().clearCookies();
  await page.goto(`/${slug}`);
  await expect(heading(page, businessName)).toBeVisible();
  await expect(page.getByText("Silk press")).toBeVisible();
  await expect(page.getByText("₦25,000")).toBeVisible();
  await expectAccessible(page);
});

test("an unknown business link shows a friendly not-found page", async ({
  page,
}) => {
  // The page streams, so the status is already sent; Next marks it noindex.
  await page.goto("/no-such-business-here");
  await expect(heading(page, "We couldn't find that page.")).toBeVisible();
  await expect(page.locator('head meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );
});
