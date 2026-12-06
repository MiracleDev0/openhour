import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/features/auth/actions";
import {
  DashboardNav,
  type NavItem,
} from "@/features/dashboard/components/nav";
import { requireBusiness } from "@/server/authz";

const NAV: NavItem[] = [{ href: "/dashboard", label: "Today" }];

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
          <DashboardNav items={NAV} />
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
    </div>
  );
}
