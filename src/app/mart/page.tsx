import { redirect } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { martHomeDepartment } from "@/modules/catalogue/logic";
import { getDepartments } from "@/modules/catalogue/queries";
import { getCurrentMarket } from "@/modules/markets/queries";

// Mart opens on the first department (brief §04: Groceries, Popular).
export default async function MartHome() {
  const market = await getCurrentMarket();
  const departments = market ? await getDepartments(market.id) : [];
  const first = martHomeDepartment(departments);
  if (first) redirect(`/mart/${first.slug}`);
  return (
    <EmptyState title="Mart shops are being set up">
      Groceries, fruit, stationery and everyday essentials from Cuncolim market will appear here.
    </EmptyState>
  );
}
