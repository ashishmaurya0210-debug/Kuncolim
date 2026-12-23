import type { Metadata } from "next";
import { connection } from "next/server";
import { requireViewer } from "@/modules/auth/session";
import { getCurrentMarket } from "@/modules/markets/queries";
import { getDeliverySettings } from "@/modules/schedules/queries";
import { DeliverySettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Settings" };

export default async function AdminSettingsPage() {
  await connection();
  await requireViewer("/admin/settings");
  const market = await getCurrentMarket();
  if (!market) return null;
  const settings = await getDeliverySettings(market.id);
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="text-sm text-muted">
          Applies to every shop and student. Changes are recorded in the audit log.
        </p>
      </div>
      <DeliverySettingsForm settings={settings} />
    </div>
  );
}
