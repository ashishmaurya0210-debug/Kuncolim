import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { RunList } from "@/components/schedule/run-list";
import { ScheduleEditor } from "@/components/schedule/schedule-editor";
import { DEFAULT_TIMEZONE } from "@/lib/time";
import { listSellers } from "@/modules/admin/queries";
import { requireViewer } from "@/modules/auth/session";
import { getCurrentMarket } from "@/modules/markets/queries";
import { getDropPoints } from "@/modules/pickup/queries";
import { localDate } from "@/modules/runs/logic";
import { getDeliverySettings, getSchedules, getSellerRuns } from "@/modules/schedules/queries";

export const metadata: Metadata = { title: "Schedules" };

export default async function AdminSchedulesPage({ searchParams }: PageProps<"/admin/schedules">) {
  await connection();
  await requireViewer("/admin/schedules");
  const sp = await searchParams;
  const market = await getCurrentMarket();
  if (!market) return null;
  const tz = market.timezone ?? DEFAULT_TIMEZONE;
  const sellers = (await listSellers(market.id)).filter((s) => s.status !== "suspended");
  const selected = sellers.find((s) => s.slug === sp.shop) ?? sellers[0] ?? null;

  const [schedules, dropPoints, settings, runs] = selected
    ? await Promise.all([
        getSchedules(selected.id),
        getDropPoints(market.id),
        getDeliverySettings(market.id),
        getSellerRuns(selected.id, localDate(new Date(), tz)),
      ])
    : [[], [], { bookingDays: 2, minCutoffGapMinutes: 30 }, []];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Delivery schedules</h1>
        <p className="text-sm text-muted">
          Any shop&rsquo;s delivery times, minimums and pickup points. Changes are recorded in the
          audit log.
        </p>
      </div>
      <nav aria-label="Shops" className="flex gap-2 overflow-x-auto pb-1">
        {sellers.map((s) => (
          <Link
            key={s.id}
            href={`/admin/schedules?shop=${s.slug}`}
            aria-current={s.id === selected?.id ? "page" : undefined}
            className={
              "flex min-h-10 shrink-0 items-center rounded-full px-4 text-sm font-semibold " +
              (s.id === selected?.id ? "bg-[#172918] text-white" : "border border-line bg-white")
            }
          >
            {s.name}
          </Link>
        ))}
      </nav>
      {selected ? (
        <>
          <ScheduleEditor
            key={selected.id}
            sellerId={selected.id}
            schedules={schedules}
            dropPoints={dropPoints}
            gapMinutes={settings.minCutoffGapMinutes}
          />
          <h2 className="pt-2 text-lg font-bold">Deliveries and orders</h2>
          <RunList runs={runs} timeZone={tz} showOrders />
        </>
      ) : (
        <p className="text-sm text-muted">Add a shop first.</p>
      )}
    </div>
  );
}
