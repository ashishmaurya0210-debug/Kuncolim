import Link from "next/link";
import { formatPaise } from "@/lib/money";
import {
  carriedOverLabel,
  fallbackText,
  minimumGap,
  newestFirst,
} from "@/modules/fulfilment/logic";
import type { SuborderView } from "@/modules/orders/queries";
import { STATUS_LABELS } from "@/modules/orders/receipt";
import { dayLabel, formatClock, formatWindow } from "@/modules/runs/logic";
import type { SellerRunView } from "@/modules/schedules/queries";

const OPEN = new Set(["confirmed", "approved", "ready"]);

/** A switched-off pickup point's name isn't readable by shops; say so instead of a blank. */
export const NO_POINT_NAME = "Pickup point switched off";
export const pointNames = (names: readonly string[]) =>
  names.length ? names.join(", ") : NO_POINT_NAME;

function OrderRow({ s, earlierDay }: { s: SuborderView; earlierDay?: boolean }) {
  const carried = carriedOverLabel(s.carriedOver);
  // An earlier day's order still open was never handed over: it can't be collected any more.
  const missed = earlierDay && OPEN.has(s.status);
  return (
    <li
      className="px-4 py-3 text-sm"
      data-order-code={s.code}
      data-arrived-at={s.arrivedAt.toISOString()}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-base font-bold tabular-nums">{s.code}</span>
        <span
          className={
            s.status === "cancelled" ? "text-danger" : missed ? "text-amber-700" : "text-muted"
          }
        >
          {missed ? "Not handed over" : STATUS_LABELS[s.status]}
        </span>
      </div>
      <p className="text-muted">
        {s.dropPointName || NO_POINT_NAME} · {fallbackText(s.fallback)}
      </p>
      {carried && OPEN.has(s.status) && !missed ? (
        <p className="font-semibold text-amber-700">{carried}</p>
      ) : null}
      <ul className="mt-1">
        {s.items.map((i) => (
          <li key={i.id} className="flex justify-between gap-2">
            <span>
              {i.quantity} × {i.name}
              {i.packSize ? <span className="text-muted"> · {i.packSize}</span> : null}
              {i.options.length ? (
                <span className="font-semibold"> · {i.options.join(", ")}</span>
              ) : null}
            </span>
            <span>{formatPaise(i.lineTotalPaise)}</span>
          </li>
        ))}
      </ul>
      {missed ? (
        <p className="mt-1 text-muted">{formatPaise(s.codPaise)} was due in cash</p>
      ) : OPEN.has(s.status) ? (
        <p className="mt-1 font-semibold">Collect in cash: {formatPaise(s.codPaise)}</p>
      ) : null}
    </li>
  );
}

/**
 * Orders with their items, newest first (codes, items, gate, cash — never PINs). `earlierDay`:
 * the delivery day has passed, so open orders show as not handed over instead of cash to collect.
 */
export function OrderList({
  orders,
  earlierDay,
}: {
  orders: readonly SuborderView[];
  earlierDay?: boolean;
}) {
  return (
    <ul className="divide-y divide-line border-t border-line">
      {newestFirst(orders).map((s) => (
        <OrderRow key={s.id} s={s} earlierDay={earlierDay} />
      ))}
    </ul>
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
      return "Ordering closed — waiting for your decision";
    case "confirmed":
      return r.decision === "deliver_anyway"
        ? "Accepted below the minimum — pack and deliver"
        : "Accepted — pack and deliver";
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
        const gap = minimumGap(shown, r.minimumPaise);
        return (
          <li
            key={r.id}
            className="rounded-2xl border border-line bg-white"
            data-run-date={r.runDate}
          >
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
              <p className="text-sm text-muted">{pointNames(r.dropPointNames)}</p>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  {live.length
                    ? `${live.length} order${live.length === 1 ? "" : "s"}`
                    : open
                      ? "No orders yet"
                      : "No open orders"}{" "}
                  · {formatPaise(shown)} of your {formatPaise(r.minimumPaise)} minimum
                  {r.totalAtCutoffPaise != null ? " at the order-by time" : ""}
                  {gap.reached ? (
                    " · reached"
                  ) : (
                    <span className="font-semibold">
                      {" "}
                      · {formatPaise(gap.gapPaise)} {open ? "to go" : "short"}
                    </span>
                  )}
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
              {linkPrefix && live.length ? (
                <Link
                  href={`${linkPrefix}${r.id}`}
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-action"
                >
                  Packing list and orders →
                </Link>
              ) : null}
            </div>
            {showOrders && live.length ? <OrderList orders={live} /> : null}
            {showOrders && done.length ? (
              <details className="border-t border-line text-sm">
                <summary className="cursor-pointer px-4 py-2 text-muted">
                  {done.length} cancelled or finished order{done.length === 1 ? "" : "s"}
                </summary>
                <OrderList orders={done} />
              </details>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
