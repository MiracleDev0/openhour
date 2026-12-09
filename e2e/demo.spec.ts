import { execSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";

// The sample businesses, made once if this database doesn't have them yet.
test.beforeAll(() => {
  execSync("pnpm demo:reset --if-missing", { stdio: "inherit" });
});

const card = (page: Page, name: string) =>
  page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name }) });

test("a visitor books with a sample business from the landing page", async ({
  page,
}) => {
  test.slow();
  await page.goto("/");
  await page.getByRole("link", { name: "Try the demo" }).click();
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: "Try it with a sample business",
    }),
  ).toBeVisible();

  await card(page, "Toye Glam")
    .getByRole("link", { name: "Book as a customer" })
    .click();
  await expect(page).toHaveURL(/\/toye-glam$/);
  await expect(page.getByRole("note")).toContainText(
    "Toye Glam is a demo business.",
  );
});

test("a visitor opens a sample dashboard, with its settings locked", async ({
  page,
}) => {
  test.slow();
  await page.goto("/#demo");
  await card(page, "Grace Line")
    .getByRole("button", { name: "Open the dashboard" })
    .click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.getByText("You're looking around Grace Line, a demo."),
  ).toBeVisible();

  await page.goto("/dashboard/settings");
  await expect(
    page.getByText(
      "This is a demo business, so its settings can't be changed.",
    ),
  ).toBeVisible();
  const saves = page.getByRole("button", { name: /^Save/ });
  await expect(saves.first()).toBeDisabled();
});
