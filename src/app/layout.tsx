import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SiteHeader } from "@/components/site-header";
import { getCurrentMarket } from "@/modules/markets/queries";

export const metadata: Metadata = {
  title: {
    default: "Kuncolim — Everything you need, right at your campus",
    template: "%s · Kuncolim",
  },
  description:
    "Order groceries, fruit, stationery and food from nearby shops. Every shop combines campus orders into one scheduled delivery.",
  applicationName: "Kuncolim",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffdc32",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const market = await getCurrentMarket();

  return (
    <html lang="en" data-mode="mart" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-action focus:px-4 focus:py-2 focus:text-action-foreground"
        >
          Skip to content
        </a>
        <SiteHeader marketName={market?.name ?? null} />
        <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 py-5">
          {children}
        </main>
      </body>
    </html>
  );
}
