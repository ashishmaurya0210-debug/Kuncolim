import type { Metadata } from "next";
import { connection } from "next/server";
import { requireViewer } from "@/modules/auth/session";
import { getCurrentMarket } from "@/modules/markets/queries";
import { getAllDropPoints } from "@/modules/schedules/queries";
import { PickupPointRow, NewPickupPoint } from "./forms";

export const metadata: Metadata = { title: "Pickup points" };

export default async function PickupPointsPage() {
  await connection();
  await requireViewer("/admin/pickup-points");
  const market = await getCurrentMarket();
  if (!market) return null;
  const points = await getAllDropPoints(market.id);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Pickup points</h1>
        <p className="text-sm text-muted">
          Where students collect orders. A switched-off point disappears from the header and
          checkout; shops then need to untick it in their schedules.
        </p>
      </div>
      <ul className="space-y-2">
        {points.map((p) => (
          <li key={p.id}>
            <PickupPointRow point={p} />
          </li>
        ))}
      </ul>
      <NewPickupPoint />
    </div>
  );
}
