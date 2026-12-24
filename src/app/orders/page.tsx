import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { EmptyState } from "@/components/empty-state";
import { formatPaise } from "@/lib/money";
import { DEFAULT_TIMEZONE } from "@/lib/time";
import { getSessionUserId, requireViewer } from "@/modules/auth/session";
import { getCurrentMarket } from "@/modules/markets/queries";
import { getMyOrders } from "@/modules/orders/queries";
import { STATUS_LABELS } from "@/modules/orders/receipt";
import { dayLabel, formatClock, formatWindow } from "@/modules/runs/logic";

export const metadata: Metadata = { title: "Your orders" };

export default async function OrdersPage() {
  await connection();
  // Signed-in id first (no database trip), then viewer, orders and market together.
  const userId = (await getSessionUserId()) ?? (await requireViewer("/orders")).id;
  const [, orders, market] = await Promise.all([
    requireViewer("/orders"),
    getMyOrders(userId),
    getCurrentMarket(),
  ]);
  const tz = market?.timezone ?? DEFAULT_TIMEZONE;
  const now = new Date();

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Your orders</h1>
      {orders.length === 0 ? (
        <EmptyState title="No orders yet">
          Orders you place appear here, with one receipt per shop.{" "}
          <Link href="/mart" className="font-semibold text-action underline">
            Start shopping
          </Link>
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {orders.map((o) => (
            <li key={o.id}>
              <Link
                href={`/orders/${o.id}`}
                className="block rounded-2xl border border-line bg-white px-4 py-3 transition hover:shadow-md"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-bold">Order {o.orderNumber}</span>
                  <span className="text-sm text-muted">
                    {dayLabel(o.createdAt, now, tz) || "Today"}, {formatClock(o.createdAt, tz)}
                  </span>
                </div>
                <ul className="mt-2 space-y-1 text-sm">
                  {o.suborders.map((s) => (
                    <li key={s.id} className="flex flex-wrap justify-between gap-x-3">
                      <span>
                        <span className="font-semibold tabular-nums">{s.code}</span> ·{" "}
                        {s.seller.name} · {dayLabel(s.deliveryStartAt, now, tz) || "Today"}{" "}
                        {formatWindow(s.deliveryStartAt, s.deliveryEndAt, tz)}
                      </span>
                      <span
                        className={
                          s.status === "cancelled" || s.status === "no_show"
                            ? "text-danger"
                            : "text-muted"
                        }
                      >
                        {STATUS_LABELS[s.status]}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-sm font-semibold">
                  Due at pickup:{" "}
                  {formatPaise(
                    o.suborders
                      .filter((s) => ["confirmed", "approved", "ready"].includes(s.status))
                      .reduce((sum, s) => sum + s.codPaise, 0),
                  )}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
