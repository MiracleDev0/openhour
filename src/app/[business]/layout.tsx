import { Wordmark } from "@/ui/wordmark";

/** The frame around every public page of a business: booking, confirmation. */
export default function PublicBusinessLayout({
  children,
}: LayoutProps<"/[business]">) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-4 sm:px-6">
      <main className="flex-1 pt-8 pb-12 sm:pt-14">{children}</main>
      <footer className="flex items-center justify-center gap-2 border-t border-rule py-6 text-xs text-ink-2">
        Bookings by <Wordmark className="text-sm" />
      </footer>
    </div>
  );
}
