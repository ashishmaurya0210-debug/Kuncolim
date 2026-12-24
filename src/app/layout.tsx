import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";
import { SiteHeader } from "@/components/site-header";
import { CONTAINER } from "@/lib/layout";
import { ViewCartBar } from "@/components/view-cart-bar";
import { formatPaise } from "@/lib/money";
import { MODE_HEADER } from "@/lib/mode";
import { getSessionUserId, getViewer, hasRole } from "@/modules/auth/session";
import { initialsOf } from "@/modules/auth/types";
import { EMPTY_CART, getCart } from "@/modules/cart/queries";
import { martHomePath } from "@/modules/catalogue/logic";
import { getDepartments } from "@/modules/catalogue/queries";
import { getCurrentMarket } from "@/modules/markets/queries";
import { getDropPoints, getSelectedDropPoint } from "@/modules/pickup/queries";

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
  // One round trip: profile, roles, cart, pickup points and departments are read together (each
  // once per request, shared with the page).
  const userId = await getSessionUserId();
  const marketP = getCurrentMarket();
  const [market, viewer, h, fullCart, dropPoints, departments] = await Promise.all([
    marketP,
    getViewer(),
    headers(),
    getCart(userId),
    marketP.then((m) => (m ? getDropPoints(m.id) : [])),
    marketP.then((m) => (m ? getDepartments(m.id) : [])),
  ]);
  const mode = h.get(MODE_HEADER) === "food" ? "food" : "mart";
  const cart = hasRole(viewer, "student") ? fullCart : EMPTY_CART;
  const selectedDropPoint = await getSelectedDropPoint(dropPoints);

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
          martHref={martHomePath(departments)}
          initials={viewer ? initialsOf(viewer) : null}
          cartCount={cart.itemCount}
          dropPoints={dropPoints}
          selectedDropPointId={selectedDropPoint?.id ?? null}
        />
        <main id="main" className={`${CONTAINER} flex-1 py-4 pb-24 md:py-5 md:pb-10`}>
          {children}
        </main>
        <ViewCartBar count={cart.itemCount} totalLabel={formatPaise(cart.totalPaise)} />
      </body>
    </html>
  );
}
