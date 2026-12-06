import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { nextOnboardingStep } from "@/features/business/queries";
import { baseURL } from "@/server/auth";
import { requireBusiness } from "@/server/authz";
import { buttonVariants } from "@/ui/button";
import { CopyButton } from "@/ui/copy-button";
import { StepHeader, StepSkeleton } from "../step-header";

export const metadata: Metadata = { title: "Share your link" };

async function Step() {
  const ctx = await requireBusiness();
  const pending = await nextOnboardingStep(ctx.businessId);
  if (pending) redirect(pending);
  const link = new URL(`/${ctx.slug}`, baseURL).toString();

  return (
    <div className="space-y-8">
      <div className="rounded-md border border-rule bg-surface p-4 sm:p-5">
        <p className="text-xs font-medium text-ink-2">Your booking link</p>
        <p className="mt-1 font-mono text-base break-all text-ink">{link}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <CopyButton value={link} variant="primary" />
          <Link
            href={`/${ctx.slug}`}
            target="_blank"
            className={buttonVariants({ variant: "secondary" })}
          >
            Open your page
          </Link>
        </div>
      </div>
      <p className="text-sm text-ink-2">
        Put it in your Instagram bio or WhatsApp status. Bookings will appear on
        your dashboard.
      </p>
      <Link href="/dashboard" className={buttonVariants({ size: "lg" })}>
        Go to your dashboard
      </Link>
    </div>
  );
}

export default function ShareStepPage() {
  return (
    <>
      <StepHeader
        step={4}
        title="You're ready for bookings"
        description="Share this link with your customers."
      />
      <Suspense fallback={<StepSkeleton />}>
        <Step />
      </Suspense>
    </>
  );
}
