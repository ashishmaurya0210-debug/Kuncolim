import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";
import { formatPaise } from "@/lib/money";
import { DEFAULT_TIMEZONE } from "@/lib/time";
import { getSessionUserId, requireViewer } from "@/modules/auth/session";
import { CANCEL_KIND_LABELS, type SuborderOptions } from "@/modules/fulfilment/logic";
import { getCurrentMarket } from "@/modules/markets/queries";
import {
  closeDueRuns,
  getMyOrder,
  getMyOrderOptions,
  type SuborderView,
} from "@/modules/orders/queries";
import { STATUS_LABELS } from "@/modules/orders/receipt";
import { dayLabel, formatClock, formatWindow } from "@/modules/runs/logic";
import { PartActions, type PartActionsProps } from "./order-actions";
import { DownloadReceipt, PinReveal } from "./receipt-actions";

export const metadata: Metadata = { title: "Order" };

const ACTIVE = new Set(["confirmed", "approved", "ready"]);

function at(date: Date | null, now: Date, tz: string): string {
  if (!date) return "";
  const day = dayLabel(date, now, tz);
  return `${formatClock(date, tz)}${day === "Tomorrow" ? " tomorrow" : day ? ` on ${day}` : ""}`;
}

/** One line about what happened to this part, for its student. */
function statusNote(s: SuborderView, now: Date, tz: string): string | null {
  if (s.status === "cancelled") {
    const label = s.cancelKind ? CANCEL_KIND_LABELS[s.cancelKind] : "Cancelled";
    return s.cancelKind === "no_fault" && s.cancelReason
      ? `${label}: ${s.cancelReason}.`
      : `${label}.`;
  }
  if (s.status === "no_show")
    return "Not collected. The shop reported it and the Kuncolim team checked.";
  if (s.status === "collected")
    return s.collectedAt ? `Collected at ${at(s.collectedAt, now, tz)}.` : null;
  if (s.status === "ready") return `The shop is at ${s.dropPointName}. Show your code and PIN.`;
  if (s.status === "approved") return "The shop accepted this order and is packing it.";
  if (s.runStatus === "awaiting_decision")
    return "Orders are closed. Waiting for the shop to confirm the delivery.";
  return null;
}

function toActions(s: SuborderView, o: SuborderOptions, now: Date, tz: string): PartActionsProps {
  const rs = o.cantCollect.reschedule;
  return {
    suborderId: s.id,
    shopName: s.seller.name,
    code: s.code,
    dropPointName: s.dropPointName,
    freeUntil: at(o.freeCancelUntil, now, tz),
    orderBy: at(o.cutoffAt, now, tz),
    cancel: o.cancel,
    cantCollect: {
      allowed: o.cantCollect.allowed,
      cancelKind: o.cantCollect.cancelKind,
      reschedule: rs.available
        ? {
            available: true,
            runId: rs.runId,
            label: `${dayLabel(rs.deliveryStartAt, now, tz) || "Today"} ${formatWindow(rs.deliveryStartAt, rs.deliveryEndAt, tz)}`,
          }
        : rs,
    },
  };
}

export default async function OrderPage({ params, searchParams }: PageProps<"/orders/[id]">) {
  await connection();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const path = `/orders/${id}`;
  // Signed-in id first (no database trip), then viewer, order, options and market together.
  const userId = (await getSessionUserId()) ?? (await requireViewer(path)).id;
  if (!z.uuid().safeParse(id).success) notFound();
  const [, firstOrder, firstOptions, market] = await Promise.all([
    requireViewer(path),
    getMyOrder(userId, id),
    getMyOrderOptions(id),
    getCurrentMarket(),
  ]);
  let order = firstOrder;
  let options = firstOptions;
  if (!order) notFound();
  const now = new Date();
  // The minute job closes deliveries at the order-by time. If this order's delivery is due but
  // not closed yet, close it now and read again, so the page never shows a stale state.
  if (order.suborders.some((s) => s.runStatus === "open" && s.cutoffAt <= now)) {
    await closeDueRuns();
    [order, options] = await Promise.all([getMyOrder(userId, id), getMyOrderOptions(id)]);
    if (!order) notFound();
  }
  const tz = market?.timezone ?? DEFAULT_TIMEZONE;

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
        const o = options[s.id];
        const when = `${dayLabel(s.deliveryStartAt, now, tz) || "Today"} ${formatWindow(s.deliveryStartAt, s.deliveryEndAt, tz)}`;
        const note = statusNote(s, now, tz);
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

            {note || s.rescheduled || s.movedByShopIntoThisRun || s.removedItems.length ? (
              <div className="space-y-1 border-b border-line px-4 py-3 text-sm">
                {note ? <p>{note}</p> : null}
                {s.movedByShopIntoThisRun && active ? (
                  <p>
                    The shop moved this order here because the earlier delivery didn&rsquo;t reach
                    its minimum. You have a new PIN.
                    {o?.cancel.kind === "no_fault"
                      ? ` You can cancel without it counting against you until ${at(s.cutoffAt, now, tz)}.`
                      : ""}
                  </p>
                ) : null}
                {s.rescheduled && active ? (
                  <p>You rescheduled this order (allowed once). Your PIN changed.</p>
                ) : null}
                {s.removedItems.length ? (
                  <p>
                    The shop couldn&rsquo;t supply {s.removedItems.join(", ")}. It was removed and
                    the total below is revised.
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="grid gap-4 px-4 py-4 sm:grid-cols-2">
              <div>
                <p className="text-xs text-muted">Order code</p>
                <p className="text-2xl font-extrabold tabular-nums">{s.code}</p>
                {active ? (
                  <div className="mt-2 space-y-1">
                    <PinReveal suborderId={s.id} />
                    <p className="text-xs text-muted">
                      The PIN works until midnight on the delivery day.
                    </p>
                  </div>
                ) : null}
              </div>
              <div className="text-sm">
                <p className="text-xs text-muted">Pickup</p>
                <p className="font-semibold">{s.dropPointName}</p>
                <p>{when}</p>
                <p className="text-muted">
                  {s.fallback === "move"
                    ? "If the delivery misses its minimum: move once to the next delivery"
                    : "If the delivery misses its minimum: cancel this part (not counted against you)"}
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
                <dt>
                  {s.status === "collected" ? "Paid at pickup (cash)" : "Due at pickup (cash)"}
                </dt>
                <dd>{formatPaise(active || s.status === "collected" ? s.codPaise : 0)}</dd>
              </div>
              {active && o?.cancel.allowed && o.cancel.kind === "free" ? (
                <p className="pt-1 text-xs text-muted">
                  Free to cancel until {at(o.freeCancelUntil, now, tz)}. After that, until the
                  order-by time ({at(o.cutoffAt, now, tz)}), a cancellation is recorded as late.
                </p>
              ) : null}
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
                  codPaise: active || s.status === "collected" ? s.codPaise : 0,
                }}
              />
              {active && o ? <PartActions {...toActions(s, o, now, tz)} /> : null}
            </footer>
          </section>
        );
      })}
    </div>
  );
}
