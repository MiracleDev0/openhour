import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/features/auth/actions";
import {
  DashboardNav,
  type NavItem,
} from "@/features/dashboard/components/nav";
import { Shortcuts } from "@/features/dashboard/components/shortcuts";
import { can, ROLE_LABEL, type Role } from "@/core/permissions";
import { DashboardDemoBanner } from "@/features/demo/components/demo-banner";
import { requireBusiness } from "@/server/authz";

const DAY_TO_DAY: NavItem[] = [
  { href: "/dashboard", label: "Today", shortcut: "T" },
  { href: "/dashboard/calendar", label: "Calendar", shortcut: "C" },
  { href: "/dashboard/bookings", label: "Bookings", shortcut: "B" },
];
/** The menu for a role: only the screens the rules let them use. */
function navFor(role: Role): NavItem[] {
  return [
    ...DAY_TO_DAY,
    ...(can(role, "customers.view")
      ? [{ href: "/dashboard/customers", label: "Customers" }]
      : []),
    ...(can(role, "services.edit")
      ? [{ href: "/dashboard/services", label: "Services" }]
      : []),
    ...(can(role, "team.manage")
      ? [{ href: "/dashboard/staff", label: "Staff and hours" }]
      : []),
    ...(can(role, "business.settings")
      ? [{ href: "/dashboard/settings", label: "Settings" }]
      : []),
  ];
}

function NavSkeleton() {
  return (
    <div aria-hidden className="flex gap-1 lg:flex-col">
      {[0, 1, 2].map((i) => (
        <span key={i} className="h-9 w-24 rounded-sm bg-paper/10 lg:w-full" />
      ))}
    </div>
  );
}

/** Staff see their day; managers also the team; the owner, everything. */
async function Nav() {
  const ctx = await requireBusiness();
  return <DashboardNav items={navFor(ctx.role)} />;
}

async function BusinessName() {
  const ctx = await requireBusiness();
  return (
    <span className="block truncate font-display text-lg text-paper">
      {ctx.businessName}
    </span>
  );
}

async function DemoNote() {
  const ctx = await requireBusiness();
  return ctx.isDemo ? (
    <DashboardDemoBanner businessName={ctx.businessName} />
  ) : null;
}

async function Account() {
  const ctx = await requireBusiness();
  return (
    <span className="block truncate text-xs text-paper/75">
      {ctx.user.name} · {ROLE_LABEL[ctx.role]}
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
        <div className="flex min-h-14 items-center justify-between gap-4 px-4 py-2 lg:min-h-0 lg:flex-col lg:items-stretch lg:px-4 lg:py-0 lg:pt-6">
          <div className="min-w-0">
            <Link
              href="/dashboard"
              className="block min-w-0 rounded-sm focus-visible:outline-paper"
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
            {/* Who's signed in: in the rail's footer on wide screens. */}
            <div className="lg:hidden">
              <Suspense fallback={null}>
                <Account />
              </Suspense>
            </div>
          </div>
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
      <main className="min-w-0 px-4 py-8 sm:px-8 lg:py-10">
        <Suspense fallback={null}>
          <DemoNote />
        </Suspense>
        {children}
      </main>
      <Shortcuts />
    </div>
  );
}
