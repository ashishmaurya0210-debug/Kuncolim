import type { Metadata } from "next";
import type { ReactNode } from "react";
import { connection } from "next/server";
import { DecisionPanel } from "@/components/fulfilment/decision-panel";
import { formatPaise } from "@/lib/money";
import { DEFAULT_TIMEZONE } from "@/lib/time";
import { requireViewer } from "@/modules/auth/session";
import { decisionChoices } from "@/modules/fulfilment/logic";
import { getExceptions, type SellerRequestView } from "@/modules/fulfilment/queries";
import { getCurrentMarket } from "@/modules/markets/queries";
import { dayLabel, formatClock, formatWindow } from "@/modules/runs/logic";
import { CancelOrder, RequestDecision, ResetPin, ResolveNoShow } from "./exception-actions";

export const metadata: Metadata = { title: "Needs action" };

const REQUEST_TEXT: Record<SellerRequestView["kind"], { title: string; approve: string }> = {
  cancel_order: { title: "Cancel an order", approve: "Approve: cancel the order" },
  cancel_run: { title: "Cancel a whole delivery", approve: "Approve: cancel the delivery" },
  cant_supply: { title: "Can’t supply an accepted item", approve: "Approve: remove the item" },
};

function Section({
  id,
  title,
  why,
  count,
  children,
}: {
  id: string;
  title: string;
  /** One plain line: what this is and what to do. */
  why: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="scroll-mt-20 space-y-2">
      <div>
        <h2 id={id} className="font-bold">
          {title} <span className="text-muted">({count})</span>
        </h2>
        <p className="text-sm text-muted">{why}</p>
      </div>
      {count === 0 ? (
        <p className="rounded-2xl border border-line bg-white px-4 py-3 text-sm text-muted">
          Nothing here.
        </p>
      ) : (
        <ul className="space-y-2">{children}</ul>
      )}
    </section>
  );
}

const card = "space-y-3 rounded-2xl border border-line bg-white p-4 text-sm";

export default async function ExceptionsPage() {
  await connection();
  await requireViewer("/admin/exceptions");
  const market = await getCurrentMarket();
  if (!market) return null;
  const x = await getExceptions(market.id);
  const tz = market.timezone ?? DEFAULT_TIMEZONE;
  const now = new Date();
  const slot = (a: Date, b: Date) => `${dayLabel(a, now, tz) || "Today"} ${formatWindow(a, b, tz)}`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Needs action</h1>
        <p className="text-sm text-muted">
          Everything waiting for the Kuncolim team, most urgent first. Each decision needs a short
          note and is recorded in the audit log.
        </p>
      </div>

      <Section
        id="ex-locked"
        title="Locked PINs"
        why="A student typed a wrong PIN 5 times and may be waiting at the gate. Check who they are, then reset: they get a new PIN."
        count={x.lockedPins.length}
      >
        {x.lockedPins.map((l) => (
          <li key={l.suborderId} className={card}>
            <p className="font-bold">{l.code}</p>
            <p>
              {l.failedAttempts} wrong PINs; locked at {formatClock(l.lockedAt, tz)}. Check the
              student&rsquo;s identity before resetting.
            </p>
            <ResetPin suborderId={l.suborderId} />
          </li>
        ))}
      </Section>

      <Section
        id="ex-runs"
        title="Deliveries waiting for the shop's decision"
        why="Ordering closed but the shop hasn't decided. Call the shop, then record what they chose."
        count={x.undecidedRuns.length}
      >
        {x.undecidedRuns.map((r) => (
          <li key={r.id} className={card}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-bold">
                {r.sellerName} · {slot(r.deliveryStartAt, r.deliveryEndAt)}
              </p>
              {r.closedAt ? (
                <p className="text-muted">Closed at {formatClock(r.closedAt, tz)}</p>
              ) : null}
            </div>
            <p>
              {r.openOrders} order{r.openOrders === 1 ? "" : "s"} ·{" "}
              {formatPaise(r.totalAtCutoffPaise)} of {formatPaise(r.minimumPaise)} minimum
              {r.mustGo ? " · must go ahead" : ""}. Contact the shop first, then record their
              decision.
            </p>
            <DecisionPanel
              runId={r.id}
              choices={decisionChoices({
                totalAtCutoffPaise: r.totalAtCutoffPaise,
                minimumPaise: r.minimumPaise,
                mustGo: r.mustGo,
              })}
              orderCount={r.openOrders}
              timeZone={tz}
              asAdmin
            />
          </li>
        ))}
      </Section>

      <Section
        id="ex-requests"
        title="Seller requests"
        why="A shop asks to cancel an order or a delivery, or to remove an item it can't supply."
        count={x.requests.length}
      >
        {x.requests.map((q) => (
          <li key={q.id} className={card}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-bold">
                {q.sellerName}: {REQUEST_TEXT[q.kind].title}
              </p>
              <p className="text-muted">
                {dayLabel(q.requestedAt, now, tz) || "Today"} {formatClock(q.requestedAt, tz)}
              </p>
            </div>
            <p>
              {q.code ? <span className="font-semibold">{q.code}</span> : null}
              {q.itemName ? ` · ${q.itemName}` : ""}
              {q.runStartAt && q.runEndAt ? ` · ${slot(q.runStartAt, q.runEndAt)}` : ""}
            </p>
            <p className="text-muted">Reason: {q.reason}</p>
            <p className="text-xs text-muted">
              Approving records a seller failure; the student is never penalised.
            </p>
            <RequestDecision requestId={q.id} approveLabel={REQUEST_TEXT[q.kind].approve} />
          </li>
        ))}
      </Section>

      <Section
        id="ex-noshow"
        title="No-show reports to check"
        why="A shop says a student didn't come. Check before it counts against the student."
        count={x.noShowReports.length}
      >
        {x.noShowReports.map((o) => (
          <li key={o.id} className={card}>
            <p className="font-bold">
              {o.code} · {o.sellerName} · {o.dropPointName}
            </p>
            <p>
              Delivery {slot(o.deliveryStartAt, o.deliveryEndAt)}. Shop marked arrived at{" "}
              {o.arrivedAt ? formatClock(o.arrivedAt, tz) : "—"}; reported{" "}
              {o.noShowReportedAt ? formatClock(o.noShowReportedAt, tz) : ""}.
            </p>
            {o.noShowNote ? <p className="text-muted">Shop&rsquo;s note: {o.noShowNote}</p> : null}
            <ResolveNoShow suborderId={o.id} />
          </li>
        ))}
      </Section>

      <Section
        id="ex-uncollected"
        title="Orders not handed over"
        why="The delivery day ended and the order was neither collected nor reported. Close it and say whose fault it was."
        count={x.uncollected.length}
      >
        {x.uncollected.map((o) => (
          <li key={o.id} className={card}>
            <p className="font-bold">
              {o.code} · {o.sellerName} · {o.dropPointName}
            </p>
            <p>
              Delivery {slot(o.deliveryStartAt, o.deliveryEndAt)} ended. Cash due{" "}
              {formatPaise(o.codPaise)}.{" "}
              {o.arrivedAt
                ? `Shop arrived at ${formatClock(o.arrivedAt, tz)}.`
                : "Arrival was not marked."}
            </p>
            <CancelOrder suborderId={o.id} />
          </li>
        ))}
      </Section>
    </div>
  );
}
