import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const pages = [
  { path: "/", heading: /Booking and payments/ },
  { path: "/sign-up", heading: "Create your account" },
  { path: "/sign-in", heading: "Welcome back" },
  { path: "/styleguide", heading: "Paper and ink" },
];

for (const { path, heading } of pages) {
  test(`${path} renders with no accessibility violations`, async ({ page }) => {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { level: 1, name: heading }),
    ).toBeVisible();
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
      .analyze();
    expect(violations).toEqual([]);
  });
}

test("the dashboard sends signed-out visitors to sign in", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fdashboard$/);
});

test("the dialog opens and closes with Escape", async ({ page }) => {
  await page.goto("/styleguide");
  await page.getByRole("button", { name: "Cancel a booking…" }).click();
  const dialog = page.getByRole("dialog", { name: /Cancel Tola/ });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
