import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";

export const metadata: Metadata = { title: "Seller workspace" };

// Today's runs, inventory, packing lists and pickup arrive in Phases 3–5.
export default function SellerHomePage() {
  return (
    <EmptyState title="Seller workspace">
      Your shop is not set up yet. The Kuncolim team will link your account to your shop.
    </EmptyState>
  );
}
