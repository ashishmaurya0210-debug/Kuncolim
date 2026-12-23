import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";
import { formatPaise } from "@/lib/money";
import { DEFAULT_TIMEZONE } from "@/lib/time";
import { requireViewer } from "@/modules/auth/session";
import { getCurrentMarket } from "@/modules/markets/queries";
import { getMyOrder } from "@/modules/orders/queries";
import { STATUS_LABELS } from "@/modules/orders/receipt";
import { dayLabel, formatClock, formatWindow } from "@/modules/runs/logic";
import { CancelPart, DownloadReceipt, PinReveal } from "./receipt-actions";

export const metadata: Metadata = { title: "Order" };

const ACTIVE = new Set(["confirmed", "approved", "ready"]);

export default async function OrderPage({ params, searchParams }: PageProps<"/orders/[id]">) {
  await connection();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const viewer = await requireViewer(`/orders/${id}`);
  if (!z.uuid().safeParse(id).success) notFound();
  const [order, market] = await Promise.all([getMyOrder(viewer.id, id), getCurrentMarket()]);
  if (!order) notFound();
  const tz = market?.timezone ?? DEFAULT_TIMEZONE;
  const now = new Date();

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <Link href="/orders" className="text-sm font-semibold text-action">
          ← Your orders
        </Link>
        <h1 className="mt-1 text-2xl font-bold">Order {order.orderNumber}</h1>
        <p className="text-sm text-muted">
          Placed {dayLabel(order.createdAt, now, tz) || "today"} at{" "}
          {formatClock(order.createdAt, tz)}
        </p>
      </div>

      {sp.placed === "1" ? (
        <p role="status" className="rounded-xl bg-action-soft px-4 py-3 text-sm font-semibold">
          Order placed. Each shop below has its own order code and PIN — show both at pickup.
        </p>
      ) : null}

      {order.suborders.map((s) => {
        const active = ACTIVE.has(s.status);
        const cutoffDay = dayLabel(s.cutoffAt, now, tz);
        const canCancel = s.status === "confirmed" && s.cutoffAt.getTime() > now.getTime();
        const when = `${dayLabel(s.deliveryStartAt, now, tz) || "Today"} ${formatWindow(s.deliveryStartAt, s.deliveryEndAt, tz)}`;
        return (
          <section
            key={s.id}
            aria-labelledby={`sub-${s.id}`}
            className="rounded-2xl border border-line bg-white"
          >
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
              <h2 id={`sub-${s.id}`} className="flex items-center gap-2 font-bold">
                <span aria-hidden="true">{s.seller.illustration}</span>
                {s.seller.name}
              </h2>
              <span
                className={
                  "rounded-full px-3 py-1 text-xs font-semibold " +
                  (s.status === "cancelled" || s.status === "no_show"
                    ? "bg-red-50 text-danger"
                    : "bg-action-soft text-action")
                }
              >
                {STATUS_LABELS[s.status]}
              </span>
            </header>

            <div className="grid gap-4 px-4 py-4 sm:grid-cols-2">
              <div>
                <p className="text-xs text-muted">Order code</p>
                <p className="text-2xl font-extrabold tabular-nums">{s.code}</p>
                {active ? (
                  <div className="mt-2">
                    <PinReveal suborderId={s.id} />
                  </div>
                ) : null}
              </div>
              <div className="text-sm">
                <p className="text-xs text-muted">Pickup</p>
                <p className="font-semibold">{s.dropPointName}</p>
                <p>{when}</p>
                <p className="text-muted">
                  {s.fallback === "move"
                    ? "If this run can't go ahead: move to the next run"
                    : "If this run can't go ahead: cancel this part"}
                </p>
              </div>
            </div>

            <ul className="divide-y divide-line border-t border-line px-4 text-sm">
              {s.items.map((i) => (
                <li key={i.id} className="flex justify-between gap-3 py-2">
                  <span>
                    {i.quantity} × {i.name}
                    {i.packSize || i.options.length ? (
                      <span className="block text-xs text-muted">
                        {[i.packSize, ...i.options].filter(Boolean).join(" · ")}
                      </span>
                    ) : null}
                  </span>
                  <span className="font-semibold">{formatPaise(i.lineTotalPaise)}</span>
                </li>
              ))}
            </ul>

            <dl className="space-y-1 border-t border-line px-4 py-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Total</dt>
                <dd>{formatPaise(s.netPaise)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Paid online</dt>
                <dd>{formatPaise(s.advancePaise)}</dd>
              </div>
              <div className="flex justify-between font-bold">
                <dt>Due at pickup (cash)</dt>
                <dd>{s.status === "cancelled" ? formatPaise(0) : formatPaise(s.codPaise)}</dd>
              </div>
            </dl>

            <footer className="flex flex-wrap items-start justify-between gap-2 border-t border-line px-4 py-3">
              <DownloadReceipt
                timeZone={tz}
                data={{
                  orderNumber: order.orderNumber,
                  code: s.code,
                  status: s.status,
                  shopName: s.seller.name,
                  dropPointName: s.dropPointName,
                  deliveryStartAt: s.deliveryStartAt.toISOString(),
                  deliveryEndAt: s.deliveryEndAt.toISOString(),
                  cutoffAt: s.cutoffAt.toISOString(),
                  placedAt: order.createdAt.toISOString(),
                  items: s.items.map((i) => ({
                    name: i.name,
                    quantity: i.quantity,
                    lineTotalPaise: i.lineTotalPaise,
                  })),
                  netPaise: s.netPaise,
                  advancePaise: s.advancePaise,
                  codPaise: s.status === "cancelled" ? 0 : s.codPaise,
                }}
              />
              {canCancel ? (
                <div className="text-right">
                  <CancelPart suborderId={s.id} shopName={s.seller.name} />
                  <p className="text-xs text-muted">
                    Free until {formatClock(s.cutoffAt, tz)}
                    {cutoffDay === "Tomorrow" ? " tomorrow" : cutoffDay ? ` on ${cutoffDay}` : ""}
                  </p>
                </div>
              ) : null}
            </footer>
          </section>
        );
      })}
    </div>
  );
}
