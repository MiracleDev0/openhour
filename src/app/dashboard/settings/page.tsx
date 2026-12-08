import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { slugify } from "@/core/slug";
import {
  BookingLinkForm,
  BusinessProfileForm,
  PoliciesForm,
} from "@/features/business/components/settings-forms";
import {
  getBusinessSettings,
  getPreviousSlugs,
} from "@/features/business/queries";
import {
  PageHeader,
  PageSkeleton,
} from "@/features/dashboard/components/page-header";
import { timeZoneOptions } from "@/lib/time-zones";
import { baseURL } from "@/server/auth";
import { requireOwnerPage } from "@/server/authz";

export const metadata: Metadata = { title: "Settings" };

async function Settings() {
  const ctx = await requireOwnerPage();
  const [settings, previous] = await Promise.all([
    getBusinessSettings(ctx.businessId),
    getPreviousSlugs(ctx.businessId),
  ]);
  if (!settings) notFound();
  const host = new URL(baseURL).host;
  const link = `${host}/${settings.slug}`;
  const suggestion = slugify(settings.name);

  return (
    <div className="space-y-10">
      <section aria-labelledby="rules-title">
        <h2 id="rules-title" className="font-display text-xl">
          Booking rules
        </h2>
        <p className="mt-1 mb-5 text-sm text-ink-2">
          These apply to every booking made on your page.
        </p>
        <PoliciesForm initial={settings} />
      </section>
      <section
        aria-labelledby="details-title"
        className="border-t border-rule pt-6"
      >
        <h2 id="details-title" className="font-display text-xl">
          Business details
        </h2>
        <p className="mt-1 mb-5 text-sm text-ink-2">
          Shown on your booking page.
        </p>
        <BusinessProfileForm
          initial={settings}
          zones={timeZoneOptions()}
          link={link}
        />
      </section>
      <section
        aria-labelledby="link-title"
        className="border-t border-rule pt-6"
      >
        <h2 id="link-title" className="font-display text-xl">
          Your booking link
        </h2>
        <p className="mt-1 mb-5 text-sm text-ink-2">
          The address customers use to book you.
        </p>
        <BookingLinkForm
          host={host}
          slug={settings.slug}
          suggestion={suggestion !== settings.slug ? suggestion : null}
          previous={previous.filter((p) => p !== settings.slug)}
        />
      </section>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" />
      <Suspense fallback={<PageSkeleton />}>
        <Settings />
      </Suspense>
    </div>
  );
}
