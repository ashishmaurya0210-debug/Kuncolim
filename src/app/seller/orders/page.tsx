import type { Metadata } from "next";
import { connection } from "next/server";
import { RunList } from "@/components/schedule/run-list";
import { formatPaise } from "@/lib/money";
import { DEFAULT_TIMEZONE } from "@/lib/time";
import { requireViewer } from "@/modules/auth/session";
import { decisionChoices } from "@/modules/fulfilment/logic";
import { getSellerRequests, type SellerRequestView } from "@/modules/fulfilment/queries";
import { getCurrentMarket } from "@/modules/markets/queries";
import { closeDueRuns } from "@/modules/orders/queries";
import { dayLabel, formatClock, formatWindow, localDate } from "@/modules/runs/logic";
import { getSellerRuns } from "@/modules/schedules/queries";
import { getMySeller } from "@/modules/seller/queries";
import { DecisionPanel } from "@/components/fulfilment/decision-panel";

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
  await closeDueRuns();
  const market = await getCurrentMarket();
  const tz = market?.timezone ?? DEFAULT_TIMEZONE;
  const now = new Date();
  const [allRuns, requests] = await Promise.all([
    getSellerRuns(seller.id, localDate(now, tz)),
    getSellerRequests(seller.id),
  ]);
  const toDecide = allRuns.filter((r) => r.status === "awaiting_decision");
  const runs = allRuns.filter(
    (r) => r.status !== "awaiting_decision" && (r.suborders.length > 0 || r.status === "open"),
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold">Orders</h1>
        <p className="text-sm text-muted">
          After each order-by time, decide the delivery. Then open its packing list. Students show
          their order code and private PIN at pickup.
        </p>
      </div>

      {toDecide.length ? (
        <section aria-labelledby="decide" className="space-y-3">
          <h2 id="decide" className="font-bold">
            Decide {toDecide.length === 1 ? "this delivery" : `these ${toDecide.length} deliveries`}
          </h2>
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
                  {formatPaise(r.minimumPaise)} minimum.{" "}
                  {r.mustGo
                    ? "This delivery must go ahead: it has orders you moved here earlier."
                    : total >= r.minimumPaise
                      ? "Minimum reached."
                      : "Below the minimum: choose Deliver anyway or Move."}
                </p>
                <DecisionPanel
                  runId={r.id}
                  choices={choices}
                  orderCount={open.length}
                  timeZone={tz}
                />
              </article>
            );
          })}
        </section>
      ) : null}

      <section aria-labelledby="runs" className="space-y-3">
        <h2 id="runs" className="font-bold">
          Deliveries
        </h2>
        <RunList runs={runs} timeZone={tz} showOrders linkPrefix="/seller/orders/" />
      </section>

      {requests.length ? (
        <section aria-labelledby="requests" className="space-y-2">
          <h2 id="requests" className="font-bold">
            Your requests
          </h2>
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
