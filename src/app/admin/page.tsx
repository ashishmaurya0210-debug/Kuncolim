import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { formatPaise } from "@/lib/money";
import { DEFAULT_TIMEZONE } from "@/lib/time";
import { requireViewer } from "@/modules/auth/session";
import { listDepartmentsWithSeller, listSellers } from "@/modules/admin/queries";
import { minimumGap } from "@/modules/fulfilment/logic";
import { getExceptions } from "@/modules/fulfilment/queries";
import { getCurrentMarket } from "@/modules/markets/queries";
import { formatClock, formatWindow, localDate } from "@/modules/runs/logic";
import { type DayDelivery, getDeliveriesForDay } from "@/modules/schedules/queries";

export const metadata: Metadata = { title: "Today" };

const FINISHED = new Set(["completed", "cancelled", "moved"]);

/** One short outcome for a delivery that is over. */
function outcome(d: DayDelivery): string {
  if (d.status === "cancelled") return "Cancelled";
  if (d.status === "moved") return "Moved to the shop's next delivery";
  const parts = [];
  if (d.collected) parts.push(`${d.collected} collected`);
  if (d.liveOrders) parts.push(`${d.liveOrders} not handed over`);
  return parts.join(" · ") || "No orders";
}

/** Where a delivery stands, in a few words, for the admin. */
function stage(d: DayDelivery, now: Date, tz: string): { text: string; tone: string } {
  switch (d.status) {
    case "open":
      return d.cutoffAt.getTime() > now.getTime()
        ? { text: `Taking orders until ${formatClock(d.cutoffAt, tz)}`, tone: "text-action" }
        : { text: "Closing for orders", tone: "text-muted" };
    case "awaiting_decision":
      return { text: "Waiting for the shop's decision", tone: "text-amber-700" };
    case "confirmed":
      return {
        text: d.decision === "deliver_anyway" ? "Delivering below the minimum" : "Accepted",
        tone: "text-foreground",
      };
    case "moved":
      return { text: "Moved", tone: "text-muted" };
    case "completed":
      return { text: "Completed", tone: "text-muted" };
    case "cancelled":
      return { text: "Cancelled", tone: "text-danger" };
    default:
      return { text: d.status, tone: "text-muted" };
  }
}

export default async function AdminTodayPage() {
  await connection();
  await requireViewer("/admin");
  const market = await getCurrentMarket();
  if (!market) return null;
  const tz = market.timezone ?? DEFAULT_TIMEZONE;
  const now = new Date();
  const today = localDate(now, tz);
  const [x, deliveries, sellers, departments] = await Promise.all([
    getExceptions(market.id),
    getDeliveriesForDay(market.id, today),
    listSellers(market.id),
    listDepartmentsWithSeller(market.id),
  ]);

  // Most urgent first: a locked PIN can mean a student waiting at the gate right now.
  const needs = [
    {
      id: "ex-locked",
      label: "Locked PINs",
      why: "A student may be waiting at the gate.",
      count: x.lockedPins.length,
    },
    {
      id: "ex-runs",
      label: "Deliveries waiting for the shop's decision",
      why: "Students don't know yet if their order is coming.",
      count: x.undecidedRuns.length,
    },
    {
      id: "ex-requests",
      label: "Seller requests",
      why: "A shop asked to cancel or change an order.",
      count: x.requests.length,
    },
    {
      id: "ex-noshow",
      label: "No-show reports to check",
      why: "Check before it counts against a student.",
      count: x.noShowReports.length,
    },
    {
      id: "ex-uncollected",
      label: "Orders not handed over",
      why: "The delivery day ended without a handover.",
      count: x.uncollected.length,
    },
  ];
  const waiting = needs.reduce((n, i) => n + i.count, 0);
  const toGo = deliveries.filter((d) => !FINISHED.has(d.status));
  const finished = deliveries.filter((d) => FINISHED.has(d.status));
  const active = sellers.filter((s) => s.status === "active");
  const noOwner = active.filter((s) => s.members.length === 0);
  const dateLabel = new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: tz,
  }).format(now);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Today</h1>
        <p className="text-sm text-muted">
          {dateLabel} · updated {formatClock(now, tz)}. What needs you first, then every
          shop&rsquo;s deliveries.
        </p>
      </div>

      <section aria-labelledby="needs" className="space-y-2">
        <h2 id="needs" className="font-bold">
          Needs action <span className="text-muted">({waiting})</span>
        </h2>
        {waiting === 0 ? (
          <p className="rounded-2xl border border-line bg-white px-4 py-3 text-sm text-muted">
            Nothing needs action right now.
          </p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-white">
            {needs
              .filter((n) => n.count > 0)
              .map((n) => (
                <li key={n.id}>
                  <Link
                    href={`/admin/exceptions#${n.id}`}
                    className="flex min-h-14 items-center justify-between gap-3 px-4 py-2"
                  >
                    <span>
                      <span className="block font-semibold">{n.label}</span>
                      <span className="block text-sm text-muted">{n.why}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-sm font-bold text-amber-800">
                        {n.count}
                      </span>
                      <span aria-hidden="true">→</span>
                    </span>
                  </Link>
                </li>
              ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="today-deliveries" className="space-y-2">
        <div>
          <h2 id="today-deliveries" className="font-bold">
            Today&rsquo;s deliveries <span className="text-muted">({toGo.length} to go)</span>
          </h2>
          <p className="text-sm text-muted">Every shop, soonest first.</p>
        </div>
        {toGo.length === 0 ? (
          <p className="rounded-2xl border border-line bg-white px-4 py-3 text-sm text-muted">
            {deliveries.length ? "All of today's deliveries are over." : "No deliveries today."}
          </p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-white">
            {toGo.map((d) => {
              const s = stage(d, now, tz);
              const gap = minimumGap(d.totalPaise, d.minimumPaise);
              return (
                <li key={d.id} data-delivery="to-go" className="space-y-1 px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-semibold">
                      {d.sellerName} · {formatWindow(d.deliveryStartAt, d.deliveryEndAt, tz)}
                    </p>
                    <span className={"text-xs font-semibold " + s.tone}>{s.text}</span>
                  </div>
                  <p className="text-muted">
                    {d.dropPointNames.join(", ") || "Pickup point switched off"} ·{" "}
                    {d.liveOrders
                      ? `${d.liveOrders} order${d.liveOrders === 1 ? "" : "s"}`
                      : "No orders yet"}{" "}
                    · {formatPaise(d.totalPaise)} of {formatPaise(d.minimumPaise)} ·{" "}
                    {gap.reached ? (
                      "minimum reached"
                    ) : (
                      <strong className="font-semibold text-foreground">
                        {formatPaise(gap.gapPaise)} {d.status === "open" ? "to go" : "short"}
                      </strong>
                    )}
                  </p>
                  {d.sellerSlug ? (
                    <Link
                      href={`/admin/schedules?shop=${d.sellerSlug}`}
                      className="inline-flex min-h-10 items-center font-semibold text-action"
                    >
                      Open this shop&rsquo;s deliveries →
                    </Link>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {finished.length ? (
          <details className="rounded-2xl border border-line bg-white">
            <summary className="flex min-h-12 cursor-pointer items-center px-4 text-sm font-semibold">
              Finished today ({finished.length})
            </summary>
            <ul className="divide-y divide-line border-t border-line">
              {finished.map((d) => (
                <li key={d.id} className="flex flex-wrap justify-between gap-2 px-4 py-2 text-sm">
                  <span>
                    {d.sellerName} · {formatWindow(d.deliveryStartAt, d.deliveryEndAt, tz)}
                  </span>
                  <span className="text-muted">{outcome(d)}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      <section aria-labelledby="setup" className="space-y-3">
        <h2 id="setup" className="font-bold">
          Setup
        </h2>
        {noOwner.length ? (
          <p role="note" className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm">
            {noOwner.length} shop{noOwner.length === 1 ? " has" : "s have"} no owner account (
            {noOwner.map((s) => s.name).join(", ")}). Only an admin can decide{" "}
            {noOwner.length === 1 ? "its" : "their"} deliveries.{" "}
            <Link href="/admin/sellers" className="font-semibold text-action underline">
              Invite owners
            </Link>
          </p>
        ) : null}
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ["Active Mart shops", active.filter((s) => s.kind === "mart").length],
            ["Active restaurants", active.filter((s) => s.kind === "restaurant").length],
            ["Awaiting invite", sellers.filter((s) => s.status === "invited").length],
            ["Items listed", sellers.reduce((n, s) => n + s.productCount, 0)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl border border-line bg-white p-4">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="text-2xl font-bold">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="rounded-2xl border border-line bg-white p-4">
          <h3 className="mb-2 font-semibold">Mart departments</h3>
          <ul className="divide-y divide-line text-sm">
            {departments.map((d) => (
              <li key={d.id} className="flex min-h-10 items-center justify-between">
                <span>{d.name}</span>
                <span className={d.sellerName ? "font-semibold" : "text-danger"}>
                  {d.sellerName ?? "No shop yet"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
