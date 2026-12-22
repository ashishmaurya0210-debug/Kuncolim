import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { requireViewer } from "@/modules/auth/session";

export const metadata: Metadata = { title: "Your orders" };

// Orders arrive with checkout (Phase 4).
export default async function OrdersPage() {
  await requireViewer("/orders");
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Your orders</h1>
      <EmptyState title="No orders yet">
        Orders you place appear here, with one receipt per shop.{" "}
        <Link href="/mart" className="font-semibold text-action underline">
          Start shopping
        </Link>
      </EmptyState>
    </div>
  );
}
