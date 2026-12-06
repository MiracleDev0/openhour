import { Wordmark } from "@/ui/wordmark";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col items-center px-4 py-10 sm:justify-center">
      <Wordmark className="mb-8" />
      <main className="w-full max-w-sm rounded-md border border-rule bg-surface p-6 sm:p-8">
        {children}
      </main>
    </div>
  );
}
