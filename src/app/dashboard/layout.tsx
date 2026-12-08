import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/features/auth/actions";
import {
  DashboardNav,
  type NavItem,
} from "@/features/dashboard/components/nav";
import { Shortcuts } from "@/features/dashboard/components/shortcuts";
import { requireBusiness } from "@/server/authz";

const DAY_TO_DAY: NavItem[] = [
  { href: "/dashboard", label: "Today", shortcut: "T" },
  { href: "/dashboard/calendar", label: "Calendar", shortcut: "C" },
  { href: "/dashboard/bookings", label: "Bookings", shortcut: "B" },
];
const OWNER_NAV: NavItem[] = [
  ...DAY_TO_DAY,
  { href: "/dashboard/customers", label: "Customers" },
  { href: "/dashboard/services", label: "Services" },
  { href: "/dashboard/staff", label: "Staff and hours" },
  { href: "/dashboard/settings", label: "Settings" },
];

function NavSkeleton() {
  return (
    <div aria-hidden className="flex gap-1 lg:flex-col">
      {[0, 1, 2].map((i) => (
        <span key={i} className="h-9 w-24 rounded-sm bg-paper/10 lg:w-full" />
      ))}
    </div>
  );
}

/** Staff only see their day; setup screens are the owner's. */
async function Nav() {
  const ctx = await requireBusiness();
  return <DashboardNav items={ctx.role === "owner" ? OWNER_NAV : DAY_TO_DAY} />;
}

async function BusinessName() {
  const ctx = await requireBusiness();
  return (
    <span className="block truncate font-display text-lg text-paper">
      {ctx.businessName}
    </span>
  );
}

async function Account() {
  const ctx = await requireBusiness();
  return (
    <span className="block truncate text-xs text-paper/75">
      {ctx.user.name} · {ctx.role === "owner" ? "Owner" : "Staff"}
    </span>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      {/* A dark rail on wide screens; a bar across the top on phones and tablets. */}
      <aside className="bg-ink text-paper lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className="flex h-14 items-center justify-between gap-4 px-4 lg:h-auto lg:flex-col lg:items-stretch lg:px-4 lg:pt-6">
          <Link
            href="/dashboard"
            className="min-w-0 rounded-sm focus-visible:outline-paper"
          >
            <Suspense
              fallback={
                <span className="block h-6 w-32 rounded-sm bg-paper/10">
                  <span className="sr-only">Dashboard</span>
                </span>
              }
            >
              <BusinessName />
            </Suspense>
          </Link>
          <form action={signOut} className="lg:hidden">
            <button
              type="submit"
              className="h-9 rounded-sm px-2 text-sm text-paper/75 hover:text-paper focus-visible:outline-paper"
            >
              Sign out
            </button>
          </form>
        </div>
        <div className="overflow-x-auto border-t border-paper/10 px-2 py-2 lg:mt-6 lg:flex-1 lg:border-0 lg:px-2">
          <Suspense fallback={<NavSkeleton />}>
            <Nav />
          </Suspense>
        </div>
        <div className="hidden border-t border-paper/10 px-4 py-4 lg:block">
          <Suspense fallback={null}>
            <Account />
          </Suspense>
          <form action={signOut}>
            <button
              type="submit"
              className="mt-2 h-8 rounded-sm text-sm text-paper/75 hover:text-paper focus-visible:outline-paper"
            >
              Sign out
            </button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 px-4 py-8 sm:px-8 lg:py-10">{children}</main>
      <Shortcuts />
    </div>
  );
}
