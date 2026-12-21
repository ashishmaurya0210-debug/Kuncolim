import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";
import { SiteHeader } from "@/components/site-header";
import { ViewCartBar } from "@/components/view-cart-bar";
import { formatPaise } from "@/lib/money";
import { MODE_HEADER } from "@/lib/mode";
import { getViewer, hasRole } from "@/modules/auth/session";
import { initialsOf } from "@/modules/auth/types";
import { getCart } from "@/modules/cart/queries";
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
  const [market, viewer, h] = await Promise.all([getCurrentMarket(), getViewer(), headers()]);
  const mode = h.get(MODE_HEADER) === "food" ? "food" : "mart";
  const cart = await getCart(hasRole(viewer, "student") ? (viewer?.id ?? null) : null);

  return (
    <html lang="en" data-mode={mode} className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-action focus:px-4 focus:py-2 focus:text-action-foreground"
        >
          Skip to content
        </a>
        <SiteHeader
          marketName={market?.name ?? null}
          initials={viewer ? initialsOf(viewer) : null}
          cartCount={cart.itemCount}
        />
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 pb-24 md:pb-8">
          {children}
        </main>
        <ViewCartBar count={cart.itemCount} totalLabel={formatPaise(cart.totalPaise)} />
      </body>
    </html>
  );
}
