import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";

export const metadata: Metadata = { title: "Cart" };

// The shared Mart + Food Court cart arrives in Phase 4.
export default function CartPage() {
  return (
    <EmptyState title="Your cart is empty">
      <Link href="/mart" className="font-semibold text-action underline underline-offset-4">
        Start shopping in Mart
      </Link>
    </EmptyState>
  );
}
