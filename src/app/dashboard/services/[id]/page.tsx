import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ServiceEditor } from "@/features/business/components/service-editor";
import { getService, listStaff } from "@/features/business/queries";
import { saveService } from "@/features/business/setup-actions";
import {
  PageHeader,
  PageSkeleton,
} from "@/features/dashboard/components/page-header";
import { requirePermissionPage } from "@/server/authz";

export const metadata: Metadata = { title: "Edit service" };

async function EditService({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermissionPage("services.edit");
  const { id } = await params;
  const [found, team] = await Promise.all([
    getService(ctx.businessId, id),
    listStaff(ctx.businessId),
  ]);
  if (!found) notFound();
  return (
    <>
      <PageHeader
        title={found.name}
        back={{ href: "/dashboard/services", label: "Services" }}
      />
      <ServiceEditor
        action={saveService.bind(null, found.id)}
        team={team}
        submitLabel="Save changes"
        initial={found}
      />
    </>
  );
}

export default function EditServicePage({
  params,
}: PageProps<"/dashboard/services/[id]">) {
  return (
    <div className="max-w-3xl">
      <Suspense fallback={<PageSkeleton />}>
        <EditService params={params} />
      </Suspense>
    </div>
  );
}
