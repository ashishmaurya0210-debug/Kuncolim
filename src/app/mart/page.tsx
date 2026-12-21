import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";

export const metadata: Metadata = { title: "Mart" };

// Departments, filters and products arrive in Phase 3 (catalogue).
export default function MartPage() {
  return (
    <EmptyState title="Mart shops are being set up">
      Groceries, fruit, stationery and everyday essentials from Cuncolim market will appear here.
    </EmptyState>
  );
}
