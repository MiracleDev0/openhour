import Link from "next/link";
import { getPublicBusiness } from "@/features/business/queries";

/** On a demo business's public pages: it's pretend, and nothing is charged. */
export async function PublicDemoBanner({ slug }: { slug: string }) {
  // Cached with the business page, so it arrives with the page, not after it.
  const biz = await getPublicBusiness(slug);
  if (!biz?.isDemo) return null;
  return (
    <p
      role="note"
      className="mb-6 rounded-sm border border-held/40 bg-held-tint px-3 py-2 text-sm"
    >
      <span className="font-medium">{biz.name} is a demo business.</span> Book
      anything you like: deposits use Paystack&apos;s test card, so nothing is
      charged, and it all resets overnight. Give your own email to see the
      confirmation.{" "}
      <Link href="/#demo" className="underline underline-offset-2">
        About the demo
      </Link>
    </p>
  );
}

/** Across the top of a demo business's dashboard. */
export function DashboardDemoBanner({
  businessName,
}: {
  businessName: string;
}) {
  return (
    <p
      role="note"
      className="mb-6 rounded-sm border border-held/40 bg-held-tint px-3 py-2 text-sm"
    >
      <span className="font-medium">
        You&apos;re looking around {businessName}, a demo.
      </span>{" "}
      Add, move and cancel bookings as much as you like: everything resets
      overnight. Open its booking page in another tab and book something to see
      it arrive here.
    </p>
  );
}
