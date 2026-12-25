import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { OrderList, RunList } from "@/components/schedule/run-list";
import { formatPaise } from "@/lib/money";
import { DEFAULT_TIMEZONE } from "@/lib/time";
import { requireViewer } from "@/modules/auth/session";
import { decisionChoices, groupSellerRuns, minimumGap } from "@/modules/fulfilment/logic";
import { getSellerRequests, type SellerRequestView } from "@/modules/fulfilment/queries";
import { getCurrentMarket } from "@/modules/markets/queries";
import { closeDueRuns } from "@/modules/orders/queries";
import { dayLabel, formatClock, formatWindow, localDate } from "@/modules/runs/logic";
import { getSellerRuns } from "@/modules/schedules/queries";
import { getMySeller } from "@/modules/seller/queries";
import { DecisionPanel } from "@/components/fulfilment/decision-panel";
import { RefreshOnReturn } from "@/components/refresh-on-return";
import { HowItWorks } from "./how-it-works";
import { OrdersTabs } from "./orders-tabs";

export const metadata: Metadata = { title: "Orders" };

const OPEN = new Set(["confirmed", "approved", "ready"]);

const REQUEST_LABELS: Record<SellerRequestView["kind"], string> = {
  cancel_order: "Cancel order",
  cancel_run: "Cancel delivery",
  cant_supply: "Can’t supply item",
};

export default async function SellerOrdersPage() {
  await connection();
  const viewer = await requireViewer("/seller/orders");
  const seller = await getMySeller(viewer.id);
  if (!seller) return null;
  const market = await getCurrentMarket();
  const tz = market?.timezone ?? DEFAULT_TIMEZONE;
  const now = new Date();
  const today = localDate(now, tz);
  let [allRuns, requests] = await Promise.all([
    getSellerRuns(seller.id, today, { keepConfirmed: true }),
    getSellerRequests(seller.id),
  ]);
  // Close a delivery whose order-by time has just passed (the minute job may not have run yet).
  if (allRuns.some((r) => r.status === "open" && r.cutoffAt <= now)) {
    await closeDueRuns();
    [allRuns, requests] = await Promise.all([
      getSellerRuns(seller.id, today, { keepConfirmed: true }),
      getSellerRequests(seller.id),
    ]);
  }
  const { toDecide, upcoming, finished, earlierNotCollected } = groupSellerRuns(allRuns, today);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold">Orders</h1>
      </div>
      <RefreshOnReturn />
      <HowItWorks />

      <OrdersTabs active="current" />

      {earlierNotCollected ? (
        <p role="note" className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm">
          {earlierNotCollected} order{earlierNotCollected === 1 ? "" : "s"} from earlier days{" "}
          {earlierNotCollected === 1 ? "wasn’t" : "weren’t"} collected. The admin resolves{" "}
          {earlierNotCollected === 1 ? "it" : "them"}.{" "}
          <Link href="/seller/orders/history" className="font-semibold text-action underline">
            See History
          </Link>
        </p>
      ) : null}

      {toDecide.length ? (
        <section aria-labelledby="decide" className="space-y-3">
          <div>
            <h2 id="decide" className="font-bold">
              Decide{" "}
              {toDecide.length === 1 ? "this delivery" : `these ${toDecide.length} deliveries`}
            </h2>
            <p className="text-sm text-muted">
              Ordering has closed. Your choice tells the students what happens next.
            </p>
          </div>
          {toDecide.map((r) => {
            const total = r.totalAtCutoffPaise ?? r.confirmedPaise;
            const open = r.suborders.filter((s) => OPEN.has(s.status));
            const choices = decisionChoices({
              totalAtCutoffPaise: total,
              minimumPaise: r.minimumPaise,
              mustGo: r.mustGo,
            });
            return (
              <article
                key={r.id}
                className="space-y-3 rounded-2xl border-2 border-amber-300 bg-white p-4"
                data-run-date={r.runDate}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-bold">
                    {dayLabel(r.deliveryStartAt, now, tz) || "Today"}{" "}
                    {formatWindow(r.deliveryStartAt, r.deliveryEndAt, tz)}
                  </p>
                  <p className="text-sm text-muted">
                    Orders closed at {formatClock(r.cutoffAt, tz)}
                  </p>
                </div>
                <p className="text-sm">
                  {open.length} order{open.length === 1 ? "" : "s"} · {formatPaise(total)} of your{" "}
                  {formatPaise(r.minimumPaise)} minimum
                  {minimumGap(total, r.minimumPaise).reached ? (
                    " — minimum reached."
                  ) : (
                    <>
                      {" — "}
                      <strong>
                        {formatPaise(minimumGap(total, r.minimumPaise).gapPaise)} short
                      </strong>
                      .
                    </>
                  )}{" "}
                  {r.mustGo
                    ? "It must go ahead: it has orders you moved here earlier."
                    : minimumGap(total, r.minimumPaise).reached
                      ? ""
                      : "Choose Deliver anyway or Move."}
                </p>
                <DecisionPanel
                  runId={r.id}
                  choices={choices}
                  orderCount={open.length}
                  timeZone={tz}
                />
                <Link
                  href={`/seller/orders/${r.id}`}
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-action"
                >
                  Packing list and orders →
                </Link>
                {open.length ? (
                  <div className="-mx-4 -mb-4">
                    <OrderList orders={open} />
                  </div>
                ) : null}
              </article>
            );
          })}
        </section>
      ) : null}

      <section aria-labelledby="runs" className="space-y-3">
        <div>
          <h2 id="runs" className="font-bold">
            Deliveries
          </h2>
          <p className="text-sm text-muted">
            Each delivery collects orders until its order-by time. Newest orders are at the top.
          </p>
        </div>
        {upcoming.length ? (
          <RunList runs={upcoming} timeZone={tz} showOrders linkPrefix="/seller/orders/" />
        ) : (
          <p className="rounded-2xl border border-line bg-white p-4 text-sm text-muted">
            No deliveries today or coming up. Add delivery times on the Schedule tab.
          </p>
        )}
      </section>

      {finished.length ? (
        <details className="rounded-2xl border border-line bg-white">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 font-semibold">
            Finished and cancelled ({finished.length})
          </summary>
          <div className="border-t border-line p-3">
            <RunList runs={finished} timeZone={tz} showOrders linkPrefix="/seller/orders/" />
          </div>
        </details>
      ) : null}

      {requests.length ? (
        <section aria-labelledby="requests" className="space-y-2">
          <div>
            <h2 id="requests" className="font-bold">
              Your requests
            </h2>
            <p className="text-sm text-muted">
              What you asked the Kuncolim team (cancel an order or a delivery, or an item you
              can&rsquo;t supply) and their answers.
            </p>
          </div>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-white text-sm">
            {requests.map((q) => (
              <li key={q.id} className="space-y-1 px-4 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-semibold">
                    {REQUEST_LABELS[q.kind]}
                    {q.code ? ` · ${q.code}` : ""}
                    {q.itemName ? ` · ${q.itemName}` : ""}
                    {q.kind === "cancel_run" && q.runStartAt && q.runEndAt
                      ? ` · ${dayLabel(q.runStartAt, now, tz) || "Today"} ${formatWindow(q.runStartAt, q.runEndAt, tz)}`
                      : ""}
                  </span>
                  <span
                    className={
                      q.status === "pending"
                        ? "text-amber-700"
                        : q.status === "approved"
                          ? "text-action"
                          : "text-muted"
                    }
                  >
                    {q.status === "pending"
                      ? "Waiting"
                      : q.status === "approved"
                        ? "Approved"
                        : "Rejected"}
                  </span>
                </div>
                <p className="text-muted">{q.reason}</p>
                {q.adminNote ? <p>Kuncolim team: {q.adminNote}</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
