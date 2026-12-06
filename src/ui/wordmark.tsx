import Link from "next/link";
import { cn } from "@/lib/cn";

export function Wordmark({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      className={cn("font-display text-xl tracking-tight text-ink", className)}
    >
      OpenHour
    </Link>
  );
}
