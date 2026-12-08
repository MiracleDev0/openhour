import type { Metadata } from "next";
import { Suspense } from "react";
import { ServiceEditor } from "@/features/business/components/service-editor";
import { listStaff } from "@/features/business/queries";
import { saveService } from "@/features/business/setup-actions";
import {
  PageHeader,
  PageSkeleton,
} from "@/features/dashboard/components/page-header";
import { requirePermissionPage } from "@/server/authz";

export const metadata: Metadata = { title: "Add a service" };

async function NewService() {
  const ctx = await requirePermissionPage("services.edit");
  const team = await listStaff(ctx.businessId);
  return (
    <ServiceEditor
      action={saveService.bind(null, null)}
      team={team}
      submitLabel="Add service"
      initial={{
        name: "",
        description: null,
        durationMin: 60,
        priceKobo: 0,
        depositKobo: 0,
        bufferBeforeMin: 0,
        bufferAfterMin: 0,
        active: true,
        staffIds: team.filter((s) => s.active).map((s) => s.id),
      }}
    />
  );
}

export default function NewServicePage() {
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Add a service"
        back={{ href: "/dashboard/services", label: "Services" }}
      />
      <Suspense fallback={<PageSkeleton />}>
        <NewService />
      </Suspense>
    </div>
  );
}
