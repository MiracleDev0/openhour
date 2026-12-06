import { redirect } from "next/navigation";
import { Suspense } from "react";
import { BusinessForm } from "@/features/business/components/business-form";
import { nextOnboardingStep } from "@/features/business/queries";
import { timeZoneOptions } from "@/lib/time-zones";
import { baseURL } from "@/server/auth";
import { getBusinessContext } from "@/server/authz";
import { StepHeader, StepSkeleton } from "./step-header";

async function Step() {
  const ctx = await getBusinessContext();
  if (!ctx) redirect("/sign-in?next=/onboarding");
  if ("businessId" in ctx) {
    redirect((await nextOnboardingStep(ctx.businessId)) ?? "/dashboard");
  }
  return (
    <BusinessForm host={new URL(baseURL).host} zones={timeZoneOptions()} />
  );
}

export default function BusinessStepPage() {
  return (
    <>
      <StepHeader
        step={1}
        title="Tell us about your business"
        description="This is what customers see on your booking page. You can change it later."
      />
      <Suspense fallback={<StepSkeleton />}>
        <Step />
      </Suspense>
    </>
  );
}
