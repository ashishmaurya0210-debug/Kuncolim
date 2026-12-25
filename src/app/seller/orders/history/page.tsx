import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { OrderList, pointNames } from "@/components/schedule/run-list";
import { formatPaise } from "@/lib/money";
import { DEFAULT_TIMEZONE } from "@/lib/time";
import { requireViewer } from "@/modules/auth/session";
import { historySummary } from "@/modules/fulfilment/logic";
import { getCurrentMarket } from "@/modules/markets/queries";
import { addDays, dayLabel, formatWindow, localDate } from "@/modules/runs/logic";
import { getSellerHistory, type SellerRunView } from "@/modules/schedules/queries";
import { getMySeller } from "@/modules/seller/queries";
import { OrdersTabs } from "../orders-tabs";

export const metadata: Metadata = { title: "Order history" };

const DAYS_PER_PAGE = 7;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const shortDate = (date: string) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );

const historyHref = (before: string, today: string) =>
  before >= today ? "/seller/orders/history" : `/seller/orders/history?before=${before}`;

/** Earlier days' deliveries that had orders, newest first, a week per page (owner, 24 Dec). */
export default async function SellerOrderHistoryPage({
  searchParams,
}: PageProps<"/seller/orders/history">) {
  await connection();
  const viewer = await requireViewer("/seller/orders/history");
  const [seller, market, params] = await Promise.all([
    getMySeller(viewer.id),
    getCurrentMarket(),
    searchParams,
  ]);
  if (!seller) return null;
  const tz = market?.timezone ?? DEFAULT_TIMEZONE;
  const now = new Date();
  const today = localDate(now, tz);
  const asked = typeof params.before === "string" && DATE.test(params.before) ? params.before : "";
  const before = asked && asked < today ? asked : today;
  const { runs, from, hasOlder } = await getSellerHistory(seller.id, before, DAYS_PER_PAGE);

  const days = new Map<string, SellerRunView[]>();
  for (const r of runs) days.set(r.runDate, [...(days.get(r.runDate) ?? []), r]);
  const yesterday = addDays(today, -1);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold">Orders</h1>
        <p className="text-sm text-muted">
          Deliveries from earlier days and what happened to each order.
        </p>
      </div>

      <OrdersTabs active="history" />

      <p className="text-sm font-semibold">
        {shortDate(from)} – {shortDate(addDays(before, -1))}
      </p>

      {runs.length === 0 ? (
        <p className="rounded-2xl border border-line bg-white p-4 text-sm text-muted">
          No orders in these days.
        </p>
      ) : (
        [...days.entries()].map(([date, dayRuns]) => {
          const label = dayLabel(dayRuns[0].deliveryStartAt, now, tz);
          return (
            <section key={date} aria-label={label} className="space-y-3">
              <h2 className="font-bold">{date === yesterday ? `Yesterday · ${label}` : label}</h2>
              <ul className="space-y-3">
                {dayRuns.map((r) => {
                  const summary = historySummary(r);
                  const kept = r.suborders.filter((s) => s.status !== "cancelled");
                  const cancelled = r.suborders.filter((s) => s.status === "cancelled");
                  return (
                    <li
                      key={r.id}
                      className="rounded-2xl border border-line bg-white"
                      data-run-date={r.runDate}
                    >
                      <div className="space-y-1 px-4 py-3">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className="font-bold">
                            {formatWindow(r.deliveryStartAt, r.deliveryEndAt, tz)}
                          </p>
                          <span
                            className={
                              "text-xs font-semibold " +
                              (summary.needsAdmin ? "text-amber-700" : "text-muted")
                            }
                          >
                            {summary.outcome}
                          </span>
                        </div>
                        <p className="text-sm text-muted">{pointNames(r.dropPointNames)}</p>
                        <p className="text-sm">
                          {summary.counts}
                          {summary.cashPaise
                            ? ` · ${formatPaise(summary.cashPaise)} taken in cash`
                            : ""}
                        </p>
                        <Link
                          href={`/seller/orders/${r.id}`}
                          className="inline-flex min-h-11 items-center text-sm font-semibold text-action"
                        >
                          Delivery details →
                        </Link>
                      </div>
                      {kept.length ? <OrderList orders={kept} earlierDay /> : null}
                      {cancelled.length ? (
                        <details className="border-t border-line text-sm">
                          <summary className="cursor-pointer px-4 py-2 text-muted">
                            {cancelled.length} cancelled order{cancelled.length === 1 ? "" : "s"}
                          </summary>
                          <OrderList orders={cancelled} earlierDay />
                        </details>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}

      <nav aria-label="Earlier and later weeks" className="flex items-center justify-between">
        {before < today ? (
          <Link
            href={historyHref(addDays(before, DAYS_PER_PAGE), today)}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-action"
          >
            ← Newer
          </Link>
        ) : (
          <span />
        )}
        {hasOlder ? (
          <Link
            href={historyHref(from, today)}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-action"
          >
            Older →
          </Link>
        ) : null}
      </nav>
    </div>
  );
}
