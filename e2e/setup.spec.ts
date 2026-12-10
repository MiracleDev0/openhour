import { expect, test } from "@playwright/test";
import {
  button,
  expectAccessible,
  field,
  heading,
  lagosDate,
  onboardedOwner,
  mainNav,
} from "./helpers";

test.skip(!process.env.DATABASE_URL, "DATABASE_URL is not set");

test("an owner manages services, staff, hours, time off and rules", async ({
  page,
}) => {
  // Over a dozen saves against the database: close to the default limit on a
  // slow connection.
  test.slow();
  const { slug } = await onboardedOwner(page);

  // ── Services ──
  await page.goto("/dashboard/services");
  await expect(heading(page, "Services")).toBeVisible();
  await expect(page.getByRole("main").getByText("Silk press")).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("link", { name: "Add a service" }).click();
  await expect(heading(page, "Add a service")).toBeVisible();
  await field(page, "Service").fill("Knotless braids");
  await field(page, "Description (optional)").fill(
    "Waist length, hair included.",
  );
  await field(page, "How long it takes").selectOption("240");
  await field(page, "Price (₦)").fill("60,000");
  await field(page, "Deposit (₦, optional)").fill("10,000");
  await field(page, "After").selectOption("15");
  await expectAccessible(page);
  await button(page, "Add service").click();

  await expect(page).toHaveURL(/\/dashboard\/services$/);
  const braids = page.getByRole("link", { name: /Knotless braids/ });
  await expect(braids).toContainText("₦60,000");
  await expect(braids).toContainText("₦10,000 deposit");
  await expect(braids).toContainText("4h · Ada Okafor");

  // Hide Silk press: it stays in the list, marked, and leaves the public page.
  await page.getByRole("link", { name: /Silk press/ }).click();
  await expect(heading(page, "Silk press")).toBeVisible();
  await field(page, "Show on my booking page").uncheck();
  await button(page, "Save changes").click();
  await expect(page).toHaveURL(/\/dashboard\/services$/);
  await expect(page.getByRole("link", { name: /Silk press/ })).toContainText(
    "Hidden",
  );

  // ── Staff ──
  await (
    await mainNav(page)
  )
    .getByRole("link", { name: "Staff and hours" })
    .click();
  await expect(heading(page, "Staff and hours")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("link", { name: "Add a staff member" }).click();
  await field(page, "Name").fill("Kemi");
  await button(page, "Add staff member").click();

  await expect(heading(page, "Kemi")).toBeVisible();
  await expectAccessible(page);

  // Kemi doesn't work Wednesdays.
  await field(page, "Wednesday").uncheck();
  await button(page, "Save hours").click();
  const hours = page.getByRole("region", { name: "Weekly hours" });
  await expect(hours.getByRole("status")).toHaveText("Saved.");

  // A day off tomorrow, then remove it again.
  const tomorrow = lagosDate(1);
  await field(page, "First day off").fill(tomorrow);
  await field(page, "Note (optional)").fill("Wedding");
  await button(page, "Add time off").click();
  const timeOff = page.getByRole("region", { name: "Time off" });
  await expect(timeOff.getByText("Wedding")).toBeVisible();
  await timeOff.getByRole("button", { name: /Remove time off/ }).click();
  await expect(timeOff.getByText("No time off booked.")).toBeVisible();

  await page.goto("/dashboard/staff");
  await expect(page.getByRole("link", { name: /Kemi/ })).toContainText(
    "Mon–Tue 09:00–18:00 · Wed closed · Thu–Sat 09:00–18:00 · Sun closed",
  );

  // ── Settings ──
  await (await mainNav(page)).getByRole("link", { name: "Settings" }).click();
  await expect(heading(page, "Settings")).toBeVisible();
  await expectAccessible(page);
  await field(page, "When can customers cancel for free?").selectOption("48");
  await button(page, "Save rules").click();
  await expect(
    page.getByRole("region", { name: "Booking rules" }).getByRole("status"),
  ).toHaveText("Saved.");

  await field(page, "About (optional)").fill("Natural hair care in Yaba.");
  await button(page, "Save details").click();
  await expect(
    page.getByRole("region", { name: "Business details" }).getByRole("status"),
  ).toHaveText("Saved.");

  // A busy owner turns off their copies of the team's booking emails.
  const emails = page.getByRole("region", { name: "Emails to you" });
  await emails.getByLabel("Email me about every booking").uncheck();
  await emails.getByRole("button", { name: "Save" }).click();
  await expect(emails.getByRole("status")).toHaveText("Saved.");

  await page.reload();
  await expect(field(page, "When can customers cancel for free?")).toHaveValue(
    "48",
  );
  await expect(
    page.getByLabel("Email me about every booking"),
  ).not.toBeChecked();

  // ── Public page reflects all of it ──
  await page.goto(`/${slug}`);
  await expect(page.getByText("Natural hair care in Yaba.")).toBeVisible();
  await expect(page.getByText("Knotless braids")).toBeVisible();
  await expect(page.getByText("Waist length, hair included.")).toBeVisible();
  await expect(page.getByText("Silk press")).toHaveCount(0);
});

test("setup pages are checked against the owner's business", async ({
  page,
}) => {
  await onboardedOwner(page);
  await page.goto("/dashboard/services/not-a-real-id");
  await expect(heading(page, "We couldn't find that page.")).toBeVisible();
  await page.goto("/dashboard/staff/00000000-0000-4000-8000-000000000000");
  await expect(heading(page, "We couldn't find that page.")).toBeVisible();
});
