import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { HoursList } from "@/features/business/components/hours-list";
import { formatNaira } from "@/core/money";
import { buttonVariants } from "@/ui/button";
import { getPublicBusiness } from "@/features/business/queries";
import Link from "next/link";
import { redirectIfMoved } from "@/features/business/moved";
import { LinkPending } from "@/ui/link-pending";

type Props = PageProps<"/[business]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { business: slug } = await params;
  const business = await getPublicBusiness(slug);
  if (!business) return { title: "Not found" };
  return {
    title: { absolute: `${business.name} · Book online` },
    description: `Book ${business.name} online.`,
  };
}

function durationText(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return `${h} hr${m ? ` ${m} min` : ""}`;
}

async function BusinessPage({ params }: Pick<Props, "params">) {
  const { business: slug } = await params;
  const business = await getPublicBusiness(slug);
  if (!business) {
    await redirectIfMoved(slug);
    notFound();
  }

  return (
    <>
      <header className="border-b border-rule pb-6">
        <h1 className="font-display text-display-lg break-words">
          {business.name}
        </h1>
        {business.about ? (
          <p className="mt-3 max-w-prose whitespace-pre-line">
            {business.about}
          </p>
        ) : null}
        {business.address ? (
          <p className="mt-2 text-ink-2">{business.address}</p>
        ) : null}
        {business.phone ? (
          <p className="mt-1 text-ink-2">
            <a
              href={`tel:${business.phone.replace(/[^+\d]/g, "")}`}
              className="underline underline-offset-4"
            >
              {business.phone}
            </a>
          </p>
        ) : null}
        <section aria-labelledby="hours-title" className="mt-5">
          <h2 id="hours-title" className="text-xs font-medium text-ink-2">
            Opening hours
          </h2>
          <HoursList hours={business.openingHours} className="mt-2" />
          <p className="mt-2 text-xs text-ink-2">
            Times in {business.timezone.replaceAll("_", " ")}
          </p>
        </section>
      </header>

      <section aria-labelledby="services-title" className="py-8">
        <h2 id="services-title" className="text-xs font-medium text-ink-2">
          Services
        </h2>
        {business.services.length ? (
          <ul className="mt-3 divide-y divide-rule-2 rounded-md border border-rule bg-surface">
            {business.services.map((s) => (
              <li
                key={s.id}
                className="relative flex items-start justify-between gap-4 px-4 py-4"
              >
                <span className="min-w-0">
                  <span className="block font-medium break-words">
                    {s.name}
                  </span>
                  <span className="text-sm text-ink-2">
                    {durationText(s.durationMin)}
                    {s.depositKobo
                      ? ` · ${formatNaira(s.depositKobo)} deposit`
                      : ""}
                  </span>
                  {s.description ? (
                    <span className="mt-1 block text-sm whitespace-pre-line text-ink-2">
                      {s.description}
                    </span>
                  ) : null}
                </span>
                <span className="flex shrink-0 flex-col items-end gap-2">
                  <span className="text-base tabular">
                    {formatNaira(s.priceKobo)}
                  </span>
                  <Link
                    href={`/${business.slug}/book/${s.id}`}
                    className={buttonVariants({ size: "sm" })}
                    aria-label={`Book ${s.name}`}
                  >
                    <LinkPending />
                    Book
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-ink-2">No services listed yet.</p>
        )}
      </section>
    </>
  );
}

function BusinessSkeleton() {
  return (
    <div aria-hidden className="space-y-4">
      <div className="h-12 w-64 max-w-full rounded-sm bg-rule-2" />
      <div className="h-5 w-80 max-w-full rounded-sm bg-rule-2" />
      <div className="mt-8 h-40 rounded-md bg-rule-2" />
    </div>
  );
}

export default function PublicBusinessPage({ params }: Props) {
  return (
    <Suspense fallback={<BusinessSkeleton />}>
      <BusinessPage params={params} />
    </Suspense>
  );
}
