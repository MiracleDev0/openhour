import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";

/** Next keeps recently visited routes mounted but hidden; match what's visible. */
export const field = (page: Page, label: string) =>
  page.getByLabel(label, { exact: true }).filter({ visible: true });

export const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name }).filter({ visible: true });

export const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).filter({ visible: true });

export async function expectAccessible(page: Page) {
  // Next sets the title just after a client-side navigation; wait for it.
  await expect(page).toHaveTitle(/\S/);
  // Colour fades would be measured half-way through; let them finish.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished),
    ),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
    .analyze();
  expect(violations).toEqual([]);
  // Nothing should make the page scroll sideways, on a phone or a desktop.
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

export const uniqueSuffix = () =>
  `${Date.now()}${Math.random().toString(36).slice(2, 6)}`;

/**
 * A row in a dashboard list: the table's row on wider screens, or the card
 * that stands in for it on phones.
 */
export const listRow = (page: Page, name: RegExp) =>
  page
    .getByRole("row", { name })
    .or(page.getByRole("listitem").filter({ hasText: name }));

/** Signs up a new owner and takes the quickest path through onboarding. */
export async function onboardedOwner(page: Page) {
  const suffix = uniqueSuffix();
  const businessName = `Setup Studio ${suffix}`;
  const password = "correct horse battery";

  await page.goto("/sign-up");
  await field(page, "Your name").fill("Ada Okafor");
  await field(page, "Email").fill(`setup-${suffix}@example.com`);
  await field(page, "Password").fill(password);
  await field(page, "Confirm password").fill(password);
  await button(page, "Create account").click();

  await expect(heading(page, "Tell us about your business")).toBeVisible();
  await field(page, "Business name").fill(businessName);
  await button(page, "Continue").click();

  await expect(heading(page, "When are you open?")).toBeVisible();
  await button(page, "Continue").click();

  await expect(heading(page, "Add your first service")).toBeVisible();
  await field(page, "Service").fill("Silk press");
  await field(page, "Price (₦)").fill("25000");
  await button(page, "Continue").click();

  await expect(heading(page, "You're ready for bookings")).toBeVisible();
  return { businessName, slug: `setup-studio-${suffix}` };
}

/** A date in Lagos, `days` from today, as YYYY-MM-DD. */
export function lagosDate(days = 0) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(
    new Date(Date.now() + days * 86_400_000),
  );
}

/** A customer in their own browser (same phone or desktop setup), with no account. */
export async function customerPage(browser: Browser) {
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

export async function fillDetails(page: Page, name: string) {
  await field(page, "Your name").fill(name);
  await field(page, "Email").fill(
    `${name.toLowerCase().replace(/\W+/g, ".")}@example.com`,
  );
  await field(page, "Phone").fill("0803 123 4567");
}

/**
 * The dashboard's main menu. Below wide screens it sits behind the Menu
 * button, so this opens it first there.
 */
export async function mainNav(page: Page) {
  if ((page.viewportSize()?.width ?? 1280) < 1024) {
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Close", exact: true }),
    ).toHaveAttribute("aria-expanded", "true");
  }
  return page.getByRole("navigation", { name: "Main" });
}
