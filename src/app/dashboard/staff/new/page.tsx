import type { Metadata } from "next";
import { Suspense } from "react";
import { StaffForm } from "@/features/business/components/staff-form";
import { listServices } from "@/features/business/queries";
import { createStaff } from "@/features/business/setup-actions";
import {
  PageHeader,
  PageSkeleton,
} from "@/features/dashboard/components/page-header";
import { requirePermissionPage } from "@/server/authz";

export const metadata: Metadata = { title: "Add a staff member" };

async function NewStaff() {
  const ctx = await requirePermissionPage("team.manage");
  const services = await listServices(ctx.businessId);
  return (
    <StaffForm
      mode="create"
      action={createStaff}
      services={services}
      initial={{
        displayName: "",
        active: true,
        serviceIds: services.filter((s) => s.active).map((s) => s.id),
      }}
    />
  );
}

export default function NewStaffPage() {
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Add a staff member"
        description="They'll start with your usual opening hours. You can change them next."
        back={{ href: "/dashboard/staff", label: "Staff and hours" }}
      />
      <Suspense fallback={<PageSkeleton />}>
        <NewStaff />
      </Suspense>
    </div>
  );
}
