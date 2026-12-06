import { expect, test, type Page } from "@playwright/test";

// Next keeps recently visited routes mounted but hidden, so a previous
// page's form can still be in the DOM. Only match what the user can see.
const field = (page: Page, label: string) =>
  page.getByLabel(label, { exact: true }).filter({ visible: true });

// Needs the app to have a migrated database (CI provides one).
test.skip(!process.env.DATABASE_URL, "DATABASE_URL is not set");

const uniqueEmail = (prefix: string) =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;

test("an owner can sign up, sign out and sign back in", async ({ page }) => {
  const email = uniqueEmail("owner");
  const password = "correct horse battery";

  await page.goto("/sign-up");
  await field(page, "Your name").fill("Tola Bakare");
  await field(page, "Email").fill(email);
  await field(page, "Password").fill(password);
  await field(page, "Confirm password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();

  // New owners go straight into business setup.
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(
    page.getByRole("heading", { name: "Tell us about your business" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);

  await field(page, "Email").fill(email);
  await field(page, "Password").fill("wrong password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "don't match",
  );

  await field(page, "Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  // Still no business, so the dashboard sends them back to setup.
  await expect(page).toHaveURL(/\/onboarding$/);
});

test("signing up twice with one email explains what to do", async ({
  page,
}) => {
  const email = uniqueEmail("dupe");
  const signUp = async () => {
    await page.goto("/sign-up");
    await field(page, "Your name").fill("Kemi Adeyemi");
    await field(page, "Email").fill(email);
    await field(page, "Password").fill("longenough123");
    await field(page, "Confirm password").fill("longenough123");
    await page.getByRole("button", { name: "Create account" }).click();
  };

  await signUp();
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.context().clearCookies();

  await signUp();
  await expect(
    page.getByText(
      "There's already an account with this email. Sign in instead.",
    ),
  ).toBeVisible();
});

test("form errors say how to fix the problem", async ({ page }) => {
  await page.goto("/sign-up");
  await field(page, "Email").fill("tola");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Enter your name")).toBeVisible();
  await expect(
    page.getByText("Enter an email address like name@example.com"),
  ).toBeVisible();
  await expect(field(page, "Email")).toHaveAttribute("aria-invalid", "true");
});

test("sign-up catches passwords that don't match", async ({ page }) => {
  await page.goto("/sign-up");
  await field(page, "Your name").fill("Ngozi Eze");
  await field(page, "Email").fill(uniqueEmail("mismatch"));
  await field(page, "Password").fill("longenough123");
  await field(page, "Confirm password").fill("longenough124");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByText(
      "The passwords don't match. Type the same password in both boxes.",
    ),
  ).toBeVisible();
  await expect(field(page, "Confirm password")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page).toHaveURL(/\/sign-up$/);
});

test("the eye button shows and hides each password", async ({ page }) => {
  await page.goto("/sign-up");
  const password = field(page, "Password");
  const confirm = field(page, "Confirm password");
  await password.fill("longenough123");
  await expect(password).toHaveAttribute("type", "password");

  const show = page
    .getByRole("button", { name: "Show password" })
    .filter({ visible: true });
  await expect(show).toHaveCount(2);
  await show.first().click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(password).toHaveValue("longenough123");
  // Each field has its own button.
  await expect(confirm).toHaveAttribute("type", "password");

  await page
    .getByRole("button", { name: "Hide password" })
    .filter({ visible: true })
    .click();
  await expect(password).toHaveAttribute("type", "password");

  await page.goto("/sign-in");
  await field(page, "Password").fill("secret-thing");
  await page
    .getByRole("button", { name: "Show password" })
    .filter({ visible: true })
    .click();
  await expect(field(page, "Password")).toHaveAttribute("type", "text");
});
