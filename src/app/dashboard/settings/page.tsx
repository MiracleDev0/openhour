import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { slugify } from "@/core/slug";
import {
  BookingLinkForm,
  BusinessProfileForm,
  EmailCopiesForm,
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
import { requirePermissionPage } from "@/server/authz";
import { buttonVariants } from "@/ui/button";
import { CopyButton } from "@/ui/copy-button";

export const metadata: Metadata = { title: "Settings" };

async function Settings() {
  const ctx = await requirePermissionPage("business.settings");
  const [settings, previous] = await Promise.all([
    getBusinessSettings(ctx.businessId),
    getPreviousSlugs(ctx.businessId),
  ]);
  if (!settings) notFound();
  const host = new URL(baseURL).host;
  const link = `${host}/${settings.slug}`;
  const fullLink = new URL(`/${settings.slug}`, baseURL).toString();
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
          The address customers use to book you. Put it in your Instagram bio,
          WhatsApp Business profile and Google Maps listing.
        </p>
        <div className="mb-8 flex flex-col gap-5 rounded-md border border-rule bg-surface p-5 sm:flex-row sm:items-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- a private, per-business image */}
          <img
            src={`/dashboard/settings/qr?v=${settings.slug}`}
            alt={`QR code that opens ${link}`}
            width={144}
            height={144}
            className="size-36 shrink-0 rounded-sm border border-rule"
          />
          <div className="min-w-0 space-y-3">
            <p className="font-mono text-sm break-all text-ink">{fullLink}</p>
            <div className="flex flex-wrap gap-2">
              <CopyButton value={fullLink} size="sm" />
              <a
                href="/dashboard/settings/qr?download=1"
                download
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                Download QR code
              </a>
            </div>
            <p className="text-xs text-ink-2">
              Print the QR code for your counter or a flyer: customers point
              their phone camera at it to book.
            </p>
          </div>
        </div>
        <BookingLinkForm
          host={host}
          slug={settings.slug}
          suggestion={suggestion !== settings.slug ? suggestion : null}
          previous={previous.filter((p) => p !== settings.slug)}
        />
      </section>
      <section
        aria-labelledby="emails-title"
        className="border-t border-rule pt-6"
      >
        <h2 id="emails-title" className="font-display text-xl">
          Emails to you
        </h2>
        <p className="mt-1 mb-5 text-sm text-ink-2">
          Customers and your staff are always emailed about their own bookings.
          This is just your copy.
        </p>
        <EmailCopiesForm initial={settings.ownerEmailCopies} />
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
