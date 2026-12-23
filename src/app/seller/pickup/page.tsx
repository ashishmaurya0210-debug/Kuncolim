import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { EmptyState } from "@/components/empty-state";
import { formatPaise } from "@/lib/money";
import { DEFAULT_TIMEZONE } from "@/lib/time";
import { requireViewer } from "@/modules/auth/session";
import { getCurrentMarket } from "@/modules/markets/queries";
import { closeDueRuns } from "@/modules/orders/queries";
import { STATUS_LABELS } from "@/modules/orders/receipt";
import { formatClock, formatWindow, localDate } from "@/modules/runs/logic";
import { getSellerRuns } from "@/modules/schedules/queries";
import { getMySeller } from "@/modules/seller/queries";
import { ArrivedButton, AutoRefresh, NoShowButton, PickupDesk } from "./pickup-desk";

export const metadata: Metadata = { title: "Pickup" };

const OPEN = new Set(["approved", "ready"]);

/** At the gate (R8.6, R8.8): Arrived, then code + PIN, then cash; no-shows after the window. */
export default async function SellerPickupPage({ searchParams }: PageProps<"/seller/pickup">) {
  await connection();
  const sp = await searchParams;
  const viewer = await requireViewer("/seller/pickup");
  const seller = await getMySeller(viewer.id);
  if (!seller) return null;
  await closeDueRuns();
  const market = await getCurrentMarket();
  const tz = market?.timezone ?? DEFAULT_TIMEZONE;
  const now = new Date();
  const today = localDate(now, tz);
  const runs = (await getSellerRuns(seller.id, today)).filter(
    (r) => r.runDate === today && (r.status === "confirmed" || r.status === "completed"),
  );

  if (runs.length === 0) {
    return (
      <EmptyState title="Nothing to hand over today">
        Deliveries appear here once you confirm them on the{" "}
        <Link href="/seller/orders" className="font-semibold text-action underline">
          Orders
        </Link>{" "}
        tab.
      </EmptyState>
    );
  }

  const run =
    runs.find((r) => r.id === sp.run) ?? runs.find((r) => r.status === "confirmed") ?? runs[0]!;
  const point = run.dropPoints.find((p) => p.id === sp.point) ?? run.dropPoints[0];
  const windowOver = now.getTime() >= run.deliveryEndAt.getTime();
  const here = run.suborders.filter((s) => s.dropPointName === point?.name);
  const waiting = here.filter((s) => OPEN.has(s.status));
  const done = here.filter((s) => !OPEN.has(s.status));

  return (
    <div className="space-y-4">
      <AutoRefresh />
      <div>
        <h1 className="text-xl font-bold">Pickup</h1>
        <p className="text-sm text-muted">
          Tap Arrived at each pickup point, then check each student&rsquo;s order code and PIN.
          Never hand over without a matching PIN.
        </p>
      </div>

      <nav aria-label="Delivery and pickup point" className="space-y-2">
        <div className="flex flex-wrap gap-2">
          {runs.map((r) => (
            <Link
              key={r.id}
              href={`/seller/pickup?run=${r.id}`}
              aria-current={r.id === run.id ? "page" : undefined}
              className={
                "flex min-h-11 items-center rounded-xl px-4 text-sm font-semibold " +
                (r.id === run.id ? "bg-[#172918] text-white" : "border border-line bg-white")
              }
            >
              {formatWindow(r.deliveryStartAt, r.deliveryEndAt, tz)}
            </Link>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {run.dropPoints.map((p) => (
            <Link
              key={p.id}
              href={`/seller/pickup?run=${run.id}&point=${p.id}`}
              aria-current={p.id === point?.id ? "page" : undefined}
              className={
                "flex min-h-11 items-center rounded-xl px-4 text-sm font-semibold " +
                (p.id === point?.id
                  ? "bg-action text-action-foreground"
                  : "border border-line bg-white")
              }
            >
              {p.name}
              {p.arrivedAt ? " ✓" : ""}
            </Link>
          ))}
        </div>
      </nav>

      {point ? (
        point.arrivedAt ? (
          <p className="rounded-xl bg-action-soft px-4 py-3 text-sm font-semibold">
            Arrived at {point.name} at {formatClock(point.arrivedAt, tz)}.
          </p>
        ) : run.status === "confirmed" && !windowOver ? (
          <ArrivedButton runId={run.id} dropPointId={point.id} dropPointName={point.name} />
        ) : (
          <p className="rounded-xl border border-line bg-white px-4 py-3 text-sm text-muted">
            Arrival wasn&rsquo;t marked at {point.name}.
          </p>
        )
      ) : null}

      {run.status === "confirmed" ? <PickupDesk timeZone={tz} /> : null}

      <section aria-labelledby="gate-list" className="rounded-2xl border border-line bg-white">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
          <h2 id="gate-list" className="font-bold">
            {point?.name}: {waiting.length} to hand over
          </h2>
          <span className="text-sm text-muted">Updates every 30 seconds</span>
        </div>
        {waiting.length ? (
          <ul className="divide-y divide-line text-sm">
            {waiting.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
              >
                <span>
                  <span className="text-base font-bold tabular-nums">{s.code}</span>{" "}
                  <span className="text-muted">· {STATUS_LABELS[s.status]}</span>
                  {s.noShowReportedAt ? (
                    <span className="text-amber-700"> · no-show reported</span>
                  ) : null}
                </span>
                <span className="font-semibold">{formatPaise(s.codPaise)}</span>
                {windowOver && point?.arrivedAt && !s.noShowReportedAt ? (
                  <NoShowButton suborderId={s.id} code={s.code} />
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-3 text-sm text-muted">Everyone here has collected.</p>
        )}
        {done.length ? (
          <details className="border-t border-line text-sm">
            <summary className="cursor-pointer px-4 py-2 text-muted">
              {done.length} collected or cancelled
            </summary>
            <ul className="divide-y divide-line">
              {done.map((s) => (
                <li key={s.id} className="flex justify-between gap-2 px-4 py-2">
                  <span className="font-semibold tabular-nums">{s.code}</span>
                  <span className="text-muted">{STATUS_LABELS[s.status]}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>
      {windowOver ? (
        <p className="text-sm text-muted">
          The delivery window has ended. Report students who didn&rsquo;t come; the Kuncolim team
          checks each report.
        </p>
      ) : null}
    </div>
  );
}
