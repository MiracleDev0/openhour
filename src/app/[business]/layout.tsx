import { Suspense } from "react";
import { PublicDemoBanner } from "@/features/demo/components/demo-banner";
import { Wordmark } from "@/ui/wordmark";

async function Banner({ params }: { params: Promise<{ business: string }> }) {
  const { business } = await params;
  return <PublicDemoBanner slug={business} />;
}

/** The frame around every public page of a business: booking, confirmation. */
export default function PublicBusinessLayout({
  children,
  params,
}: LayoutProps<"/[business]">) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-4 sm:px-6">
      <main className="flex-1 pt-8 pb-12 sm:pt-14">
        <Suspense fallback={null}>
          <Banner params={params} />
        </Suspense>
        {children}
      </main>
      <footer className="flex items-center justify-center gap-2 border-t border-rule py-6 text-xs text-ink-2">
        Bookings by <Wordmark className="text-sm" />
      </footer>
    </div>
  );
}
