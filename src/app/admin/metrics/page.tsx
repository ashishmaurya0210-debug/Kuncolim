import type { Metadata } from "next";
import { connection } from "next/server";
import { formatPaise } from "@/lib/money";
import { DEFAULT_TIMEZONE } from "@/lib/time";
import { requireViewer } from "@/modules/auth/session";
import { getPilotMetrics } from "@/modules/fulfilment/queries";
import { getCurrentMarket } from "@/modules/markets/queries";
import { formatClock } from "@/modules/runs/logic";

export const metadata: Metadata = { title: "Pilot numbers" };

type Item = [label: string, value: number | string];

/** What each group tells you, in one line. */
const WHY: Record<string, string> = {
  Orders: "Are students ordering, and do they collect what they ordered?",
  Cancellations: "How often orders are cancelled, and at which stage.",
  "Rescheduling and moves": "How often orders change delivery — by students or by shops.",
  "No-shows": "Students not collecting, as reported by shops and checked by you.",
  "Deliveries and shop burden":
    "How often deliveries reach their minimum, and how much shops must decide.",
};

function Group({ title, items }: { title: string; items: Item[] }) {
  return (
    <section aria-label={title} className="rounded-2xl border border-line bg-white">
      <div className="border-b border-line px-4 py-3">
        <h2 className="font-bold">{title}</h2>
        {WHY[title] ? <p className="text-sm text-muted">{WHY[title]}</p> : null}
      </div>
      <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
        {items.map(([label, value]) => (
          <div
            key={label}
            className="flex justify-between gap-3 border-b border-line px-4 py-2 text-sm last:border-b-0"
          >
            <dt className="text-muted">{label}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Pilot measurements (owner's list): real students only; test accounts excluded. */
export default async function PilotMetricsPage() {
  await connection();
  await requireViewer("/admin/metrics");
  const market = await getCurrentMarket();
  if (!market) return null;
  const m = await getPilotMetrics(market.id);
  const o = m.orders;
  const r = m.runs;
  const q = m.sellerRequests;
  const tz = market.timezone ?? DEFAULT_TIMEZONE;
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Pilot numbers</h1>
        <p className="text-sm text-muted">
          How the pilot is going. Real students only (test accounts left out). Updated{" "}
          {formatClock(m.generatedAt, tz)}.
        </p>
      </div>
      <Group
        title="Orders"
        items={[
          ["Orders (one per shop)", o.suborders ?? 0],
          ["Students", o.students ?? 0],
          ["Collected", `${o.collected ?? 0} (${pct(o.collected ?? 0, o.suborders ?? 0)})`],
          ["Collected in the original slot", o.collected_original_slot ?? 0],
          ["Still open", o.open ?? 0],
          ["Cash collected", formatPaise(o.cod_collected_paise ?? 0)],
        ]}
      />
      <Group
        title="Cancellations"
        items={[
          ["Free", o.cancel_free ?? 0],
          ["Late", o.cancel_late ?? 0],
          ["After the order-by time", o.cancel_after_order_by ?? 0],
          ["No reschedule possible", o.cancel_no_reschedule ?? 0],
          ["After rescheduling", o.cancel_after_reschedule ?? 0],
          ["No fault (shop, minimum, platform)", o.cancel_no_fault ?? 0],
        ]}
      />
      <Group
        title="Rescheduling and moves"
        items={[
          ["Student reschedules", o.student_reschedules ?? 0],
          ["Reschedule rate", pct(o.student_reschedules ?? 0, o.suborders ?? 0)],
          ["Collected after reschedule", o.collected_after_reschedule ?? 0],
          ["Cancelled after reschedule", o.cancel_after_reschedule ?? 0],
          ["Rescheduled before the order-by time", o.reschedule_before_order_by ?? 0],
          ["Rescheduled after the order-by time", o.reschedule_after_order_by ?? 0],
          ["Rescheduled after packing (decision)", o.reschedule_after_decision ?? 0],
          ["Rescheduled after the shop arrived", o.reschedule_after_arrival ?? 0],
          ["Students rescheduling twice or more", o.students_rescheduling_twice_or_more ?? 0],
          ["Shop moves (orders moved)", o.shop_moves ?? 0],
        ]}
      />
      <Group
        title="No-shows"
        items={[
          ["Reported by shops", o.no_show_reports ?? 0],
          ["Verified", o.no_shows_verified ?? 0],
          ["Rejected", o.no_show_reports_rejected ?? 0],
          ["Locked PINs now", m.pinsLocked],
        ]}
      />
      <Group
        title="Deliveries and shop burden"
        items={[
          ["Closed at the order-by time", r.closed ?? 0],
          ["Below minimum", r.below_minimum ?? 0],
          ["Confirm and pack", r.decided_pack ?? 0],
          ["Delivered anyway", r.decided_deliver_anyway ?? 0],
          ["Moved", r.decided_move ?? 0],
          ["Decided by an admin", r.decided_by_admin ?? 0],
          ["Waiting for a decision now", r.awaiting_decision ?? 0],
          ["Deliveries cancelled", r.cancelled ?? 0],
          ["Orders changed by shops", o.shop_changed_orders ?? 0],
          ["Seller failures", o.seller_failures ?? 0],
          [
            "Seller requests (pending / approved / rejected)",
            `${q.pending ?? 0} / ${q.approved ?? 0} / ${q.rejected ?? 0}`,
          ],
        ]}
      />
    </div>
  );
}
