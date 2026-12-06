import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ServiceForm } from "@/features/business/components/service-form";
import { getOnboardingState } from "@/features/business/queries";
import { requireBusiness } from "@/server/authz";
import { StepHeader, StepSkeleton } from "../step-header";

export const metadata: Metadata = { title: "First service" };

async function Step() {
  const ctx = await requireBusiness();
  if (ctx.role !== "owner") redirect("/dashboard");
  const state = await getOnboardingState(ctx.businessId);
  if (!state.hasHours) redirect("/onboarding/hours");
  if (state.hasService) redirect("/onboarding/share");
  return <ServiceForm />;
}

export default function ServiceStepPage() {
  return (
    <>
      <StepHeader
        step={3}
        title="Add your first service"
        description="One is enough to start taking bookings. You can add more from your dashboard."
      />
      <Suspense fallback={<StepSkeleton />}>
        <Step />
      </Suspense>
    </>
  );
}
