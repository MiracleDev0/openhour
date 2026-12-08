import { expect, test, type Page } from "@playwright/test";
import {
  button,
  expectAccessible,
  field,
  heading,
  onboardedOwner,
  uniqueSuffix,
} from "./helpers";

test.skip(!process.env.DATABASE_URL, "DATABASE_URL is not set");

/** As the owner: add a staff member, invite them, and return the link. */
async function invite(page: Page, name: string, email: string) {
  await page.goto("/dashboard/staff/new");
  await field(page, "Name").fill(name);
  await button(page, "Add staff member").click();
  await expect(heading(page, name)).toBeVisible();

  const access = page.getByRole("region", { name: "Signing in" });
  await access.getByLabel(`${name}'s email`).fill(email);
  await access.getByRole("button", { name: "Create invite link" }).click();
  await expect(access.getByText(`Invite waiting for ${email}`)).toBeVisible();
  const link = await access.getByText(/\/invite\//).textContent();
  return new URL(link!).pathname;
}

test("an owner invites a staff member, who joins and sees only their day", async ({
  page,
  browser,
}) => {
  const { businessName } = await onboardedOwner(page);
  const kemiEmail = `kemi-${uniqueSuffix()}@example.com`;
  const kemiLink = await invite(page, "Kemi", kemiEmail);
  await expectAccessible(page);

  await page.goto("/dashboard/staff");
  await expect(page.getByRole("link", { name: /Kemi/ })).toContainText(
    "Invite waiting",
  );

  // Kemi opens the link in her own browser.
  const kemiContext = await browser.newContext();
  const kemi = await kemiContext.newPage();
  await kemi.goto(kemiLink);
  await expect(heading(kemi, `Join ${businessName}`)).toBeVisible();
  await expect(kemi.getByText(kemiEmail)).toBeVisible();
  await expectAccessible(kemi);

  await kemi.getByRole("link", { name: "Create an account" }).click();
  await expect(
    kemi.getByText("Use the email address your invite was sent to."),
  ).toBeVisible();
  await field(kemi, "Your name").fill("Kemi Adeyemi");
  await field(kemi, "Email").fill(kemiEmail.toUpperCase());
  await field(kemi, "Password").fill("longenough123");
  await field(kemi, "Confirm password").fill("longenough123");
  await button(kemi, "Create account").click();

  // Back on the invite, signed in: one click to join.
  await expect(kemi).toHaveURL(new RegExp(`${kemiLink}$`));
  await button(kemi, `Join ${businessName}`).click();
  await expect(kemi).toHaveURL(/\/dashboard$/);
  const nav = kemi.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link")).toHaveText([
    /^Today/,
    /^Calendar/,
    /^Bookings/,
  ]);
  await expect(kemi.getByRole("main").getByText("Your hours")).toBeVisible();
  await expectAccessible(kemi);

  // Setup screens are the owner's.
  await kemi.goto("/dashboard/services");
  await expect(kemi).toHaveURL(/\/dashboard$/);

  // The link only works once.
  await kemi.goto(kemiLink);
  await expect(
    kemi.getByText("This invite has already been used."),
  ).toBeVisible();

  // A link for someone else doesn't work for Kemi.
  const tundeLink = await invite(
    page,
    "Tunde",
    `tunde-${uniqueSuffix()}@example.com`,
  );
  await kemi.goto(tundeLink);
  await expect(kemi.getByText("but you're signed in as")).toBeVisible();
  await expect(kemi.getByRole("button", { name: /^Join / })).toHaveCount(0);

  // The owner sees Kemi signs in, then removes her sign-in.
  await page.goto("/dashboard/staff");
  await expect(page.getByRole("link", { name: /Kemi/ })).toContainText(
    "Signs in",
  );
  await page.getByRole("link", { name: /Kemi/ }).click();
  const access = page.getByRole("region", { name: "Signing in" });
  await expect(access.getByText(kemiEmail)).toBeVisible();
  await access.getByRole("button", { name: "Remove sign-in" }).click();
  const dialog = page.getByRole("dialog", { name: "Remove Kemi's sign-in?" });
  await dialog.getByRole("button", { name: "Remove sign-in" }).click();
  await expect(access.getByLabel("Kemi's email")).toBeVisible();

  // Kemi no longer belongs to the business.
  await kemi.goto("/dashboard");
  await expect(kemi).toHaveURL(/\/onboarding$/);
  await kemiContext.close();
});

test("a broken invite link explains itself", async ({ page }) => {
  await page.goto("/invite/not-a-real-invite-token-at-all");
  await expect(heading(page, "This link doesn't work")).toBeVisible();
});

/** Someone opens their invite in their own browser, signs up and joins. */
async function join(
  browser: import("@playwright/test").Browser,
  link: string,
  name: string,
  email: string,
  businessName: string,
) {
  const context = await browser.newContext();
  const p = await context.newPage();
  await p.goto(link);
  await p.getByRole("link", { name: "Create an account" }).click();
  await field(p, "Your name").fill(name);
  await field(p, "Email").fill(email);
  await field(p, "Password").fill("longenough123");
  await field(p, "Confirm password").fill("longenough123");
  await button(p, "Create account").click();
  await button(p, `Join ${businessName}`).click();
  await expect(p).toHaveURL(/\/dashboard$/);
  return { page: p, context };
}

test("the owner makes someone a manager, who runs the team but not the business", async ({
  page,
  browser,
}) => {
  // Two people sign up and switch roles twice.
  test.slow();
  const { businessName } = await onboardedOwner(page);
  const kemiEmail = `kemi-${uniqueSuffix()}@example.com`;
  const kemiLink = await invite(page, "Kemi", kemiEmail);
  // Tunde works there but doesn't sign in.
  await page.goto("/dashboard/staff/new");
  await field(page, "Name").fill("Tunde");
  await button(page, "Add staff member").click();
  await expect(heading(page, "Tunde")).toBeVisible();

  const { page: kemi, context } = await join(
    browser,
    kemiLink,
    "Kemi Adeyemi",
    kemiEmail,
    businessName,
  );

  // The owner makes Kemi a manager.
  await page.goto("/dashboard/staff");
  await page.getByRole("link", { name: /Kemi/ }).click();
  const access = page.getByRole("region", { name: "Signing in" });
  await access.getByRole("button", { name: "Make manager" }).click();
  await expect(access.getByText(/\(manager\)/)).toBeVisible();
  await page.goto("/dashboard/staff");
  await expect(page.getByRole("link", { name: /Kemi/ })).toContainText(
    "Manager",
  );
  const ownerHref = await page
    .getByRole("link", { name: /Ada Okafor/ })
    .getAttribute("href");

  // Kemi now sees the team and customers, but not services or settings.
  await kemi.goto("/dashboard");
  const nav = kemi.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link")).toHaveText([
    /^Today/,
    /^Calendar/,
    /^Bookings/,
    /^Customers/,
    /^Staff and hours/,
  ]);
  // In the side menu, which is folded away on a phone.
  await expect(kemi.getByText(/Kemi Adeyemi · Manager/)).toBeAttached();
  for (const owners of ["/dashboard/services", "/dashboard/settings"]) {
    await kemi.goto(owners);
    await expect(kemi).toHaveURL(/\/dashboard$/);
  }

  // She can look after Tunde, but not the owner.
  await kemi.goto("/dashboard/staff");
  await expect(kemi.getByRole("link", { name: /Tunde/ })).toBeVisible();
  await expect(kemi.getByRole("link", { name: /Ada Okafor/ })).toHaveCount(0);
  await expect(kemi.getByRole("main").getByText("Owner")).toBeVisible();
  await expectAccessible(kemi);
  await kemi.goto(ownerHref!);
  await expect(kemi).toHaveURL(/\/dashboard\/staff$/);
  await kemi.getByRole("link", { name: /Tunde/ }).click();
  await expect(heading(kemi, "Tunde")).toBeVisible();
  // Inviting is fine; making managers is the owner's.
  const tundeAccess = kemi.getByRole("region", { name: "Signing in" });
  await expect(tundeAccess.getByLabel("Tunde's email")).toBeVisible();

  // Back to staff: the menu shrinks again at once.
  await access.page().goto("/dashboard/staff");
  await page.getByRole("link", { name: /Kemi/ }).click();
  await page
    .getByRole("region", { name: "Signing in" })
    .getByRole("button", { name: "Make staff" })
    .click();
  await expect(
    page
      .getByRole("region", { name: "Signing in" })
      .getByText(/sees their own day/),
  ).toBeVisible();
  await kemi.goto("/dashboard/staff");
  await expect(kemi).toHaveURL(/\/dashboard$/);
  await expect(nav.getByRole("link")).toHaveCount(3);
  await context.close();
});
