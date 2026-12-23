import type { Metadata } from "next";
import { connection } from "next/server";
import { RunList } from "@/components/schedule/run-list";
import { DEFAULT_TIMEZONE } from "@/lib/time";
import { requireViewer } from "@/modules/auth/session";
import { getCurrentMarket } from "@/modules/markets/queries";
import { localDate } from "@/modules/runs/logic";
import { getSellerRuns } from "@/modules/schedules/queries";
import { getMySeller } from "@/modules/seller/queries";

export const metadata: Metadata = { title: "Orders" };

export default async function SellerOrdersPage() {
  await connection();
  const viewer = await requireViewer("/seller/orders");
  const seller = await getMySeller(viewer.id);
  if (!seller) return null;
  const market = await getCurrentMarket();
  const tz = market?.timezone ?? DEFAULT_TIMEZONE;
  const runs = (await getSellerRuns(seller.id, localDate(new Date(), tz))).filter(
    (r) => r.suborders.length > 0 || r.status === "open",
  );

  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-xl font-bold">Orders by run</h1>
        <p className="text-sm text-muted">
          Each order shows its code, items, pickup point and the cash to collect. Students show
          their private PIN at pickup.
        </p>
      </div>
      <RunList runs={runs} timeZone={tz} showOrders />
    </div>
  );
}
