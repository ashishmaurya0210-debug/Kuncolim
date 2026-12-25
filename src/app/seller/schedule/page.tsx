import type { Metadata } from "next";
import { connection } from "next/server";
import { RunList } from "@/components/schedule/run-list";
import { ScheduleEditor } from "@/components/schedule/schedule-editor";
import { DEFAULT_TIMEZONE } from "@/lib/time";
import { requireViewer } from "@/modules/auth/session";
import { getCurrentMarket } from "@/modules/markets/queries";
import { localDate } from "@/modules/runs/logic";
import { getDropPoints } from "@/modules/pickup/queries";
import { getDeliverySettings, getSchedules, getSellerRuns } from "@/modules/schedules/queries";
import { getMySeller } from "@/modules/seller/queries";

export const metadata: Metadata = { title: "Delivery schedule" };

export default async function SellerSchedulePage() {
  await connection();
  const viewer = await requireViewer("/seller/schedule");
  const seller = await getMySeller(viewer.id);
  if (!seller) return null; // layout explains
  const market = await getCurrentMarket();
  const tz = market?.timezone ?? DEFAULT_TIMEZONE;
  const [schedules, dropPoints, settings, runs] = await Promise.all([
    getSchedules(seller.id),
    getDropPoints(seller.marketId),
    getDeliverySettings(seller.marketId),
    getSellerRuns(seller.id, localDate(new Date(), tz)),
  ]);

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div>
          <h1 className="text-xl font-bold">Delivery schedule</h1>
          <p className="text-sm text-muted">
            When you deliver to campus. Students order until the order-by time and can book up to{" "}
            {settings.bookingDays} day{settings.bookingDays === 1 ? "" : "s"} ahead. Deliveries that
            already have orders keep their times when you edit.
          </p>
        </div>
        <ScheduleEditor
          sellerId={seller.id}
          schedules={schedules}
          dropPoints={dropPoints}
          gapMinutes={settings.minCutoffGapMinutes}
        />
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-bold">Upcoming deliveries</h2>
        <RunList runs={runs} timeZone={tz} showOrders={false} />
      </section>
    </div>
  );
}
