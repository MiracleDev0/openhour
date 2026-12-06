import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  BusinessProfileForm,
  PoliciesForm,
} from "@/features/business/components/settings-forms";
import { getBusinessSettings } from "@/features/business/queries";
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
  const settings = await getBusinessSettings(ctx.businessId);
  if (!settings) notFound();
  const link = `${new URL(baseURL).host}/${settings.slug}`;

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
