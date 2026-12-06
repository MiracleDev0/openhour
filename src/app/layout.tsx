import type { Metadata, Viewport } from "next";
import { fontVariables } from "@/ui/fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "OpenHour", template: "%s · OpenHour" },
  description: "Booking and payments for people who work by the hour.",
};

export const viewport: Viewport = {
  themeColor: "#f7f5f0",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-NG" className={fontVariables}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
