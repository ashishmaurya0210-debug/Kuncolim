import Link from "next/link";
import { formatPaise } from "@/lib/money";
import { carriedOverLabel } from "@/modules/fulfilment/logic";
import type { SuborderView } from "@/modules/orders/queries";
import { STATUS_LABELS } from "@/modules/orders/receipt";
import { dayLabel, formatClock, formatWindow } from "@/modules/runs/logic";
import type { SellerRunView } from "@/modules/schedules/queries";

const OPEN = new Set(["confirmed", "approved", "ready"]);

function OrderRow({ s }: { s: SuborderView }) {
  const carried = carriedOverLabel(s.carriedOver);
  return (
    <li className="px-4 py-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-base font-bold tabular-nums">{s.code}</span>
        <span className={s.status === "cancelled" ? "text-danger" : "text-muted"}>
          {STATUS_LABELS[s.status]}
        </span>
      </div>
      <p className="text-muted">
        {s.dropPointName} ·{" "}
        {s.fallback === "move"
          ? "agreed to move if the minimum is missed"
          : "cancel if the minimum is missed"}
      </p>
      {carried && OPEN.has(s.status) ? (
        <p className="font-semibold text-amber-700">{carried}</p>
      ) : null}
      <ul className="mt-1">
        {s.items.map((i) => (
          <li key={i.id} className="flex justify-between gap-2">
            <span>
              {i.quantity} × {i.name}
              {i.packSize ? <span className="text-muted"> · {i.packSize}</span> : null}
            </span>
            <span>{formatPaise(i.lineTotalPaise)}</span>
          </li>
        ))}
      </ul>
      {OPEN.has(s.status) ? (
        <p className="mt-1 font-semibold">Collect in cash: {formatPaise(s.codPaise)}</p>
      ) : null}
    </li>
  );
}

/** Where a run stands, in words (R8.2). */
export function runStatusLabel(r: SellerRunView, now: Date, timeZone: string): string {
  switch (r.status) {
    case "open":
      return r.cutoffAt.getTime() > now.getTime()
        ? `Taking orders until ${formatClock(r.cutoffAt, timeZone)}`
        : "Closing for orders";
    case "awaiting_decision":
      return "Order-by time passed — decision needed";
    case "confirmed":
      return r.decision === "deliver_anyway"
        ? "Delivering (below minimum)"
        : "Confirmed — pack and deliver";
    case "moved":
      return "Moved — orders went to a later delivery or were cancelled";
    case "completed":
      return "Completed";
    case "cancelled":
      return "Cancelled";
    default:
      return r.status;
  }
}

/**
 * Runs with their orders, for the seller Orders tab and admin schedules. Shows codes, items,
 * pickup points and cash due — never PINs. Cancelled and finished orders are folded away.
 */
export function RunList({
  runs,
  timeZone,
  showOrders,
  linkPrefix,
}: {
  runs: SellerRunView[];
  timeZone: string;
  showOrders: boolean;
  /** e.g. "/seller/orders/": each run links to its packing list. */
  linkPrefix?: string;
}) {
  const now = new Date();
  if (runs.length === 0) {
    return (
      <p className="rounded-2xl border border-line bg-white p-4 text-sm text-muted">
        No deliveries yet.
      </p>
    );
  }
  return (
    <ul className="space-y-3">
      {runs.map((r) => {
        const live = r.suborders.filter((s) => OPEN.has(s.status));
        const done = r.suborders.filter((s) => !OPEN.has(s.status));
        const shown = r.totalAtCutoffPaise ?? r.confirmedPaise;
        const pct = r.minimumPaise
          ? Math.min(100, Math.round((shown / r.minimumPaise) * 100))
          : 100;
        const open = r.status === "open" && r.cutoffAt.getTime() > now.getTime();
        const cod = live.reduce((sum, s) => sum + s.codPaise, 0);
        return (
          <li key={r.id} className="rounded-2xl border border-line bg-white">
            <div className="space-y-2 px-4 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-bold">
                  {dayLabel(r.deliveryStartAt, now, timeZone) || "Today"}{" "}
                  {formatWindow(r.deliveryStartAt, r.deliveryEndAt, timeZone)}
                </p>
                <span
                  className={
                    "text-xs font-semibold " +
                    (r.status === "awaiting_decision"
                      ? "text-amber-700"
                      : open
                        ? "text-action"
                        : "text-muted")
                  }
                >
                  {runStatusLabel(r, now, timeZone)}
                </span>
              </div>
              <p className="text-sm text-muted">{r.dropPointNames.join(", ")}</p>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  {live.length} open order{live.length === 1 ? "" : "s"} · {formatPaise(shown)} of{" "}
                  {formatPaise(r.minimumPaise)}
                  {r.totalAtCutoffPaise != null ? " at the order-by time" : ""}
                </span>
                {showOrders && live.length ? (
                  <span className="font-semibold">Cash due {formatPaise(cod)}</span>
                ) : null}
              </div>
              <div
                role="progressbar"
                aria-label="Progress to the minimum"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                className="h-2 overflow-hidden rounded-full bg-progress-track"
              >
                <div className="h-full rounded-full bg-progress" style={{ width: `${pct}%` }} />
              </div>
              {linkPrefix && r.suborders.length ? (
                <Link
                  href={`${linkPrefix}${r.id}`}
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-action"
                >
                  Packing list and orders →
                </Link>
              ) : null}
            </div>
            {showOrders && live.length ? (
              <ul className="divide-y divide-line border-t border-line">
                {live.map((s) => (
                  <OrderRow key={s.id} s={s} />
                ))}
              </ul>
            ) : null}
            {showOrders && done.length ? (
              <details className="border-t border-line text-sm">
                <summary className="cursor-pointer px-4 py-2 text-muted">
                  {done.length} cancelled or finished order{done.length === 1 ? "" : "s"}
                </summary>
                <ul className="divide-y divide-line">
                  {done.map((s) => (
                    <OrderRow key={s.id} s={s} />
                  ))}
                </ul>
              </details>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
