import { formatPaise } from "@/lib/money";
import type { SuborderView } from "@/modules/orders/queries";
import { STATUS_LABELS } from "@/modules/orders/receipt";
import { dayLabel, formatClock, formatWindow } from "@/modules/runs/logic";
import type { SellerRunView } from "@/modules/schedules/queries";

function OrderRow({ s }: { s: SuborderView }) {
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
        {s.fallback === "move" ? "move if run can't go" : "cancel if run can't go"}
      </p>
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
      {s.status !== "cancelled" ? (
        <p className="mt-1 font-semibold">Collect in cash: {formatPaise(s.codPaise)}</p>
      ) : null}
    </li>
  );
}

/**
 * Runs with their orders, for the seller Orders tab and admin schedules. Shows codes, items,
 * pickup points and cash due — never PINs. Cancelled orders are folded away.
 */
export function RunList({
  runs,
  timeZone,
  showOrders,
}: {
  runs: SellerRunView[];
  timeZone: string;
  showOrders: boolean;
}) {
  const now = new Date();
  if (runs.length === 0) {
    return (
      <p className="rounded-2xl border border-line bg-white p-4 text-sm text-muted">No runs yet.</p>
    );
  }
  return (
    <ul className="space-y-3">
      {runs.map((r) => {
        const live = r.suborders.filter((s) => s.status !== "cancelled");
        const cancelled = r.suborders.filter((s) => s.status === "cancelled");
        const pct = r.minimumPaise
          ? Math.min(100, Math.round((r.confirmedPaise / r.minimumPaise) * 100))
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
                <span className={"text-xs font-semibold " + (open ? "text-action" : "text-muted")}>
                  {r.status === "cancelled"
                    ? "Cancelled"
                    : open
                      ? `Taking orders until ${formatClock(r.cutoffAt, timeZone)}`
                      : "Order-by time passed"}
                </span>
              </div>
              <p className="text-sm text-muted">{r.dropPointNames.join(", ")}</p>
              <div className="flex items-center justify-between text-sm">
                <span>
                  {live.length} order{live.length === 1 ? "" : "s"} ·{" "}
                  {formatPaise(r.confirmedPaise)} of {formatPaise(r.minimumPaise)}
                </span>
                {showOrders && live.length ? (
                  <span className="font-semibold">Cash due {formatPaise(cod)}</span>
                ) : null}
              </div>
              <div
                role="progressbar"
                aria-label="Progress to the run minimum"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                className="h-2 overflow-hidden rounded-full bg-progress-track"
              >
                <div className="h-full rounded-full bg-progress" style={{ width: `${pct}%` }} />
              </div>
            </div>
            {showOrders && live.length ? (
              <ul className="divide-y divide-line border-t border-line">
                {live.map((s) => (
                  <OrderRow key={s.id} s={s} />
                ))}
              </ul>
            ) : null}
            {showOrders && cancelled.length ? (
              <details className="border-t border-line text-sm">
                <summary className="cursor-pointer px-4 py-2 text-muted">
                  {cancelled.length} cancelled order{cancelled.length === 1 ? "" : "s"}
                </summary>
                <ul className="divide-y divide-line">
                  {cancelled.map((s) => (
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
