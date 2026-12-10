import { expect, test, type Page } from "@playwright/test";
import {
  button,
  expectAccessible,
  field,
  heading,
  lagosDate,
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
  // Under the business name on a phone, at the foot of the side menu on a
  // wide screen: one of the two shows at every size.
  await expect(
    kemi.getByText(/Kemi Adeyemi · Manager/).filter({ visible: true }),
  ).toHaveCount(1);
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
  const tundeHref = kemi.url();

  // Her own hours and days off are the owner's call.
  await kemi.goto("/dashboard/staff");
  await expect(kemi.getByRole("link", { name: /Kemi/ })).toHaveCount(0);

  // The owner gives Tunde a day off and suspends him; Kemi can't undo either.
  await page.goto(tundeHref);
  await field(page, "First day off").fill(lagosDate(2));
  await page
    .getByRole("region", { name: "Time off" })
    .getByRole("button", { name: "Add time off" })
    .click();
  await expect(
    page.getByRole("button", { name: /^Remove time off/ }),
  ).toBeVisible();
  await page
    .getByRole("region", { name: "Suspend" })
    .getByRole("button", { name: "Review suspension" })
    .click();
  await button(page, "Suspend Tunde").click();
  await expect(
    page.getByText("Tunde is suspended until you lift it."),
  ).toBeVisible();

  await kemi.goto(tundeHref);
  await expect(
    kemi.getByText("The owner suspended Tunde, so only the owner can lift it."),
  ).toBeVisible();
  await expect(
    kemi.getByRole("button", { name: "Lift suspension" }),
  ).toHaveCount(0);
  await expect(
    kemi
      .getByRole("region", { name: "Time off" })
      .getByText("Added by the owner"),
  ).toBeVisible();
  await expect(
    kemi.getByRole("button", { name: /^Remove time off/ }),
  ).toHaveCount(0);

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

/** The next day a new business is open (Monday to Saturday), from tomorrow. */
function nextWorkingDay() {
  const tomorrow = lagosDate(1);
  const sunday = new Date(`${tomorrow}T12:00:00Z`).getUTCDay() === 0;
  return sunday ? lagosDate(2) : tomorrow;
}

/**
 * As a new owner (Ada): add Tunde, who does every service on the same hours,
 * and book a walk-in with him on the next working day. Not today: the desk
 * also offers a time that has just started, which no longer counts as
 * upcoming, so a test run at that moment would have nothing to move.
 */
async function tundeWithABooking(page: Page) {
  const { slug } = await onboardedOwner(page);
  // New staff do every service, on the same default hours as Ada.
  await page.goto("/dashboard/staff/new");
  await field(page, "Name").fill("Tunde");
  await button(page, "Add staff member").click();
  await expect(heading(page, "Tunde")).toBeVisible();
  const tundePage = page.url();

  // A walk-in booked with Tunde, at the first time on the next working day.
  await page.goto("/dashboard/new");
  await page.getByRole("link", { name: /^Silk press/ }).click();
  await page.getByRole("link", { name: "Tunde" }).click();
  await expect(page).toHaveURL(/staff=/);
  const onDay = new URL(page.url());
  onDay.searchParams.set("date", nextWorkingDay());
  await page.goto(onDay.toString());
  const times = page.getByRole("radio", { name: /^\d{2}:\d{2}$/ });
  await expect(times.first()).toBeVisible();
  const label = (await times.first().locator("..").textContent())!.trim();
  await page.locator("label").filter({ hasText: label }).first().click();
  await field(page, "Their name").fill("Bisi Ojo");
  await field(page, "Phone").fill("0803 555 0101");
  await button(page, "Add booking").click();
  await expect(page.getByRole("dialog", { name: "Bisi Ojo" })).toBeVisible();
  return { slug, tundePage };
}

test("suspending someone moves their bookings to a free colleague", async ({
  page,
}) => {
  test.slow();
  const { slug, tundePage } = await tundeWithABooking(page);

  // Suspend him from today until lifted, after checking what happens.
  await page.goto(tundePage);
  const section = page.getByRole("region", { name: "Suspend" });
  await section.getByRole("button", { name: "Review suspension" }).click();
  await expect(heading(page, "Suspend Tunde")).toBeVisible();
  const plan = page.getByRole("region", { name: "Their bookings" });
  await expect(plan.getByRole("listitem")).toHaveCount(1);
  await expect(plan.getByRole("listitem")).toContainText("Bisi Ojo");
  await expect(plan.getByRole("listitem")).toContainText("Moves to Ada Okafor");
  await expectAccessible(page);
  await field(page, "Private note (optional)").fill("Talk on Monday");
  await button(page, "Suspend Tunde").click();

  await expect(
    page.getByText("Suspended. 1 booking moved to a colleague."),
  ).toBeVisible();
  await expect(
    page.getByText("Tunde is suspended until you lift it."),
  ).toBeVisible();
  await expect(page.getByText("Talk on Monday")).toBeVisible();
  await expectAccessible(page);

  await page.goto("/dashboard/staff");
  await expect(page.getByRole("link", { name: /Tunde/ })).toContainText(
    "Suspended",
  );

  // Customers can't choose him while he's suspended.
  await page.goto(`/${slug}`);
  await page
    .getByRole("link", { name: /Silk press/ })
    .first()
    .click();
  await expect(page.getByRole("radio", { name: "Tunde" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Tunde" })).toHaveCount(0);

  // Lifting it puts him back.
  await page.goto(tundePage);
  await page.getByRole("button", { name: "Lift suspension" }).click();
  await expect(
    page
      .getByRole("region", { name: "Suspend" })
      .getByRole("button", { name: "Review suspension" }),
  ).toBeVisible();
});

test("removing someone who has left moves their bookings and keeps their name", async ({
  page,
}) => {
  test.slow();
  const { tundePage } = await tundeWithABooking(page);

  await page.goto(tundePage);
  await page
    .getByRole("region", { name: "Remove from team" })
    .getByRole("link", { name: "Remove Tunde…" })
    .click();
  await expect(heading(page, "Remove Tunde from the team")).toBeVisible();
  const plan = page.getByRole("region", { name: "Their upcoming bookings" });
  await expect(plan.getByRole("listitem")).toHaveCount(1);
  await expect(plan.getByRole("listitem")).toContainText("Moves to Ada Okafor");
  await expectAccessible(page);
  await button(page, "Remove Tunde").click();

  await expect(
    page.getByText(
      "Tunde was removed from the team. 1 booking moved to a colleague.",
    ),
  ).toBeVisible();
  const former = page.getByRole("region", { name: "Former staff" });
  await expect(former).toContainText("Tunde");
  await expect(page.getByRole("link", { name: /Tunde/ })).toHaveCount(0);
  await expectAccessible(page);

  // Someone never booked can be deleted outright.
  await page.goto("/dashboard/staff/new");
  await field(page, "Name").fill("Zainab");
  await button(page, "Add staff member").click();
  await expect(heading(page, "Zainab")).toBeVisible();
  await page.getByRole("link", { name: "Remove Zainab…" }).click();
  await expect(heading(page, "Delete Zainab")).toBeVisible();
  await button(page, "Delete Zainab").click();
  await expect(page.getByText("Zainab was deleted.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Zainab/ })).toHaveCount(0);
});

test("time off over a booking shows what happens, then moves it", async ({
  page,
}) => {
  test.slow();
  const { tundePage } = await tundeWithABooking(page);

  await page.goto(tundePage);
  const timeOff = page.getByRole("region", { name: "Time off" });
  await field(page, "First day off").fill(lagosDate(0));
  await field(page, "Last day off").fill(lagosDate(7));
  await timeOff.getByRole("button", { name: "Add time off" }).click();

  // Nothing saved yet: it says what will happen first.
  const review = timeOff.getByRole("alert");
  await expect(review).toContainText("There's a booking in these days.");
  await expect(review.getByRole("listitem")).toContainText(
    "Moves to Ada Okafor",
  );
  await expect(timeOff.getByText("No time off booked.")).toBeVisible();
  await timeOff
    .getByRole("button", { name: "Add time off and update bookings" })
    .click();

  await expect(
    timeOff.getByText("1 booking moved to a colleague."),
  ).toBeVisible();
  await expect(timeOff.getByText("No time off booked.")).toHaveCount(0);
});
