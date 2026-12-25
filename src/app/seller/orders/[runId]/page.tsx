import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";
import { DecisionPanel } from "@/components/fulfilment/decision-panel";
import { NO_POINT_NAME, pointNames, runStatusLabel } from "@/components/schedule/run-list";
import { formatPaise } from "@/lib/money";
import { DEFAULT_TIMEZONE } from "@/lib/time";
import { requireViewer } from "@/modules/auth/session";
import {
  carriedOverLabel,
  decisionChoices,
  historySummary,
  packingGroups,
  pickingList,
} from "@/modules/fulfilment/logic";
import { getSellerRequests } from "@/modules/fulfilment/queries";
import { getCurrentMarket } from "@/modules/markets/queries";
import { closeDueRuns } from "@/modules/orders/queries";
import { STATUS_LABELS } from "@/modules/orders/receipt";
import { dayLabel, formatWindow, localDate } from "@/modules/runs/logic";
import { getSellerRun } from "@/modules/schedules/queries";
import { getMySeller } from "@/modules/seller/queries";
import { RequestButton } from "../request-button";

export const metadata: Metadata = { title: "Packing list" };

const OPEN = new Set(["confirmed", "approved", "ready"]);

export default async function SellerRunPage({ params }: PageProps<"/seller/orders/[runId]">) {
  await connection();
  const { runId } = await params;
  const viewer = await requireViewer(`/seller/orders/${runId}`);
  if (!z.uuid().safeParse(runId).success) notFound();
  const seller = await getMySeller(viewer.id);
  if (!seller) return null;
  const [firstRun, market, firstRequests] = await Promise.all([
    getSellerRun(seller.id, runId),
    getCurrentMarket(),
    getSellerRequests(seller.id),
  ]);
  let run = firstRun;
  let requests = firstRequests;
  if (!run) notFound();
  const now = new Date();
  if (run.status === "open" && run.cutoffAt <= now) {
    await closeDueRuns();
    [run, requests] = await Promise.all([
      getSellerRun(seller.id, runId),
      getSellerRequests(seller.id),
    ]);
    if (!run) notFound();
  }
  const tz = market?.timezone ?? DEFAULT_TIMEZONE;
  const pending = requests.filter((q) => q.status === "pending");
  const pendingFor = (id: string) => pending.some((q) => q.suborderId === id || q.runId === id);

  // Only what the packing list needs reaches the page (no student records).
  const orders = run.suborders.map((s) => ({
    id: s.id,
    code: s.code,
    status: s.status,
    dropPointName: s.dropPointName,
    carriedOver: s.carriedOver,
    codPaise: s.codPaise,
    items: s.items,
  }));
  const open = orders.filter((o) => OPEN.has(o.status));
  const closed = orders.filter((o) => !OPEN.has(o.status));
  const picking = pickingList(open);
  const groups = packingGroups(open, run.dropPointNames);
  const total = run.totalAtCutoffPaise ?? run.confirmedPaise;
  const accepted = run.status === "confirmed";
  const today = run.runDate === localDate(now, tz);
  const earlierDay = run.runDate < localDate(now, tz);

  return (
    <div className="space-y-4">
      <div>
        <Link
          href={earlierDay ? "/seller/orders/history" : "/seller/orders"}
          className="text-sm font-semibold text-action"
        >
          {earlierDay ? "← History" : "← All deliveries"}
        </Link>
        <h1 className="mt-1 text-xl font-bold">
          {dayLabel(run.deliveryStartAt, now, tz) || "Today"}{" "}
          {formatWindow(run.deliveryStartAt, run.deliveryEndAt, tz)}
        </h1>
        <p className="text-sm text-muted">
          {earlierDay ? historySummary(run).outcome : runStatusLabel(run, now, tz)} ·{" "}
          {pointNames(run.dropPointNames)}
        </p>
      </div>

      {earlierDay && open.length ? (
        <p role="note" className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm">
          The delivery day has passed, so{" "}
          {open.length === 1 ? "this order" : `these ${open.length} orders`} can&rsquo;t be handed
          over any more. The admin resolves {open.length === 1 ? "it" : "them"}.
        </p>
      ) : null}

      {run.status === "awaiting_decision" ? (
        <section className="space-y-3 rounded-2xl border-2 border-amber-300 bg-white p-4">
          <p className="text-sm">
            {open.length} order{open.length === 1 ? "" : "s"} · {formatPaise(total)} of your{" "}
            {formatPaise(run.minimumPaise)} minimum.
          </p>
          <DecisionPanel
            runId={run.id}
            choices={decisionChoices({
              totalAtCutoffPaise: total,
              minimumPaise: run.minimumPaise,
              mustGo: run.mustGo,
            })}
            orderCount={open.length}
            timeZone={tz}
          />
        </section>
      ) : null}

      {accepted && today ? (
        <Link
          href={`/seller/pickup?run=${run.id}`}
          className="flex min-h-12 items-center justify-center rounded-xl bg-action px-5 font-semibold text-action-foreground"
        >
          Go to pickup — hand over with code and PIN
        </Link>
      ) : null}

      {open.length ? (
        <>
          <section aria-labelledby="picking" className="rounded-2xl border border-line bg-white">
            <div className="border-b border-line px-4 py-3">
              <h2 id="picking" className="font-bold">
                1. Pick these items
              </h2>
              <p className="text-sm text-muted">The total of each item across all the orders.</p>
            </div>
            <ul className="divide-y divide-line text-sm">
              {picking.map((p) => (
                <li key={`${p.label}-${p.detail}`} className="flex justify-between gap-3 px-4 py-2">
                  <span>
                    {p.label}
                    {p.detail ? <span className="text-muted"> · {p.detail}</span> : null}
                  </span>
                  <span className="font-bold tabular-nums">× {p.quantity}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="packing" className="space-y-3">
            <div>
              <h2 id="packing" className="font-bold">
                2. Pack one bag per order
              </h2>
              <p className="text-sm text-muted">
                Grouped by pickup point. Mark each bag with its order code; never write the PIN.
              </p>
            </div>
            {groups.map((g) => (
              <div key={g.dropPointName} className="rounded-2xl border border-line bg-white">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
                  <h3 className="font-bold">{g.dropPointName || NO_POINT_NAME}</h3>
                  <span className="text-sm">
                    {g.orders.length} bag{g.orders.length === 1 ? "" : "s"} · cash{" "}
                    {formatPaise(g.codPaise)}
                  </span>
                </div>
                <ul className="divide-y divide-line">
                  {g.orders.map((o) => {
                    const carried = carriedOverLabel(o.carriedOver);
                    return (
                      <li key={o.id} className="space-y-1 px-4 py-3 text-sm">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-lg font-extrabold tabular-nums">{o.code}</span>
                          <span className="text-muted">{STATUS_LABELS[o.status]}</span>
                        </div>
                        {carried ? <p className="font-semibold text-amber-700">{carried}</p> : null}
                        <ul>
                          {o.items.map((i) => (
                            <li
                              key={i.id}
                              className="flex flex-wrap items-center justify-between gap-2"
                            >
                              <span>
                                {i.quantity} × {i.name}
                                {[i.packSize, ...i.options].filter(Boolean).length ? (
                                  <span className="text-muted">
                                    {" "}
                                    · {[i.packSize, ...i.options].filter(Boolean).join(" · ")}
                                  </span>
                                ) : null}
                              </span>
                              {o.status !== "confirmed" && !pendingFor(o.id) ? (
                                <RequestButton
                                  kind="cant_supply"
                                  targetId={i.id}
                                  label="Can’t supply"
                                  prompt={`Why can’t you supply ${i.name}?`}
                                />
                              ) : null}
                            </li>
                          ))}
                        </ul>
                        <p className="font-semibold">Collect in cash: {formatPaise(o.codPaise)}</p>
                        {pendingFor(o.id) ? (
                          <p className="text-amber-700">Request waiting for the Kuncolim team.</p>
                        ) : (
                          <RequestButton
                            kind="cancel_order"
                            targetId={o.id}
                            label="Ask to cancel this order"
                            prompt={`Why should ${o.code} be cancelled?`}
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        </>
      ) : (
        <p className="rounded-2xl border border-line bg-white p-4 text-sm text-muted">
          No open orders in this delivery.
        </p>
      )}

      {open.length ? (
        <section className="rounded-2xl border border-line bg-white p-4 text-sm">
          <p className="font-semibold">Can&rsquo;t do this delivery at all?</p>
          {pendingFor(run.id) ? (
            <p className="text-amber-700">Request waiting for the Kuncolim team.</p>
          ) : (
            <RequestButton
              kind="cancel_run"
              targetId={run.id}
              label="Ask to cancel the whole delivery"
              prompt="What happened?"
            />
          )}
        </section>
      ) : null}

      {closed.length ? (
        <details className="rounded-2xl border border-line bg-white text-sm">
          <summary className="cursor-pointer px-4 py-3 text-muted">
            {closed.length} cancelled or finished order{closed.length === 1 ? "" : "s"}
          </summary>
          <ul className="divide-y divide-line border-t border-line">
            {closed.map((o) => (
              <li key={o.id} className="flex justify-between gap-2 px-4 py-2">
                <span className="font-semibold tabular-nums">{o.code}</span>
                <span className="text-muted">{STATUS_LABELS[o.status]}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
