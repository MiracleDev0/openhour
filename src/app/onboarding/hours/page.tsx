import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { defaultWeeklyHours, isOpenAnyDay } from "@/core/hours";
import { saveOwnerHours } from "@/features/business/actions";
import { HoursForm } from "@/features/business/components/hours-form";
import { getStaffForUser, getStaffHours } from "@/features/business/queries";
import { requireBusiness } from "@/server/authz";
import { StepHeader, StepSkeleton } from "../step-header";

export const metadata: Metadata = { title: "Opening hours" };

async function Step() {
  const ctx = await requireBusiness();
  if (ctx.role !== "owner") redirect("/dashboard");
  const me = await getStaffForUser(ctx.businessId, ctx.user.id);
  const saved = me ? await getStaffHours(me.id) : null;
  const initial = saved && isOpenAnyDay(saved) ? saved : defaultWeeklyHours();
  return <HoursForm initial={initial} action={saveOwnerHours} />;
}

export default function HoursStepPage() {
  return (
    <>
      <StepHeader
        step={2}
        title="When are you open?"
        description="Customers can only book inside these hours. Most businesses keep the usual Monday to Saturday."
      />
      <Suspense fallback={<StepSkeleton />}>
        <Step />
      </Suspense>
    </>
  );
}
