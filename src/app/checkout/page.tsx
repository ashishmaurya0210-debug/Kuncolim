import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { EmptyState } from "@/components/empty-state";
import { formatPaise } from "@/lib/money";
import { requireViewer } from "@/modules/auth/session";
import { defaultChoice } from "@/modules/orders/logic";
import { getDropPoints, getSelectedDropPoint } from "@/modules/pickup/queries";
import { slotLabel } from "@/modules/runs/logic";
import { getOpenRuns } from "@/modules/runs/queries";
import { getDeliverySettings } from "@/modules/schedules/queries";
import { getShopContext } from "@/modules/shop/context";
import { CheckoutForm, type CheckoutSection } from "./checkout-form";

export const metadata: Metadata = { title: "Checkout" };

export default async function CheckoutPage() {
  await connection();
  const [, { market, isStudent, cart }] = await Promise.all([
    requireViewer("/checkout"),
    getShopContext(),
  ]);

  if (!market || !isStudent) {
    return (
      <EmptyState title="Checkout is for students">
        Switch to your student workspace from your profile to place orders.
      </EmptyState>
    );
  }

  const martGroups = cart.groups.filter((g) => g.seller.kind === "mart");
  const foodGroups = cart.groups.filter((g) => g.seller.kind === "restaurant");

  if (martGroups.length === 0) {
    return (
      <EmptyState title={foodGroups.length ? "Food orders open soon" : "Your cart is empty"}>
        {foodGroups.length ? (
          <>
            Food Court ordering opens with online payment. Your food stays in your{" "}
            <Link href="/cart" className="font-semibold text-action underline">
              cart
            </Link>
            .
          </>
        ) : (
          <Link href="/mart" className="font-semibold text-action underline">
            Start shopping in Mart
          </Link>
        )}
      </EmptyState>
    );
  }

  const [dropPoints, runs, settings] = await Promise.all([
    getDropPoints(market.id),
    getOpenRuns(
      market.id,
      martGroups.map((g) => g.seller.id),
    ),
    getDeliverySettings(market.id),
  ]);
  const preferred = await getSelectedDropPoint(dropPoints);
  const now = new Date();

  const sections: CheckoutSection[] = martGroups.map((g) => {
    const sellerRuns = runs.filter((r) => r.sellerId === g.seller.id);
    const choice = defaultChoice(sellerRuns, preferred?.id ?? null, now);
    return {
      seller: g.seller,
      lines: g.lines.map((l) => ({
        id: l.id,
        name: l.product.name,
        detail: [l.product.packSize, ...l.options.map((o) => o.name)].filter(Boolean).join(" · "),
        quantity: l.quantity,
        totalPaise: l.lineTotalPaise,
        available: l.product.available,
      })),
      subtotalPaise: g.subtotalPaise,
      slots: sellerRuns.map((r) => ({
        id: r.id,
        label: slotLabel(r, now, market.timezone),
        progress: `${formatPaise(r.confirmedPaise)} of ${formatPaise(r.minimumPaise)} minimum so far`,
        // In the admin's pickup-point order.
        dropPoints: dropPoints.filter((d) => r.dropPointIds.includes(d.id)),
      })),
      defaultRunId: choice.runId,
      defaultDropPointId: choice.dropPointId,
    };
  });

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Checkout</h1>
      <p className="text-sm text-muted">
        Each shop delivers its own part. Choose a slot and pickup point for each one — you&rsquo;ll
        get a separate receipt, order code and PIN per shop.
      </p>
      <CheckoutForm
        sections={sections}
        terms={{
          lateWindowMinutes: settings.late_cancel_window_minutes,
          mistakeMinutes: settings.mistake_window_minutes,
        }}
        foodShops={foodGroups.map((g) => ({
          name: g.seller.name,
          subtotalLabel: formatPaise(g.subtotalPaise),
        }))}
      />
    </div>
  );
}
