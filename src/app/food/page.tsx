import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";

export const metadata: Metadata = { title: "Food Court" };

// Restaurants, categories and menus arrive in Phase 3 (catalogue).
export default function FoodCourtPage() {
  return (
    <EmptyState title="Restaurants are being set up">
      Order from Cuncolim restaurants and collect with the rest of your campus run.
    </EmptyState>
  );
}
