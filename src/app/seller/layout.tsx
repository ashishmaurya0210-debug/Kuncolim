import Link from "next/link";
import { AccessDenied } from "@/components/access-denied";
import { EmptyState } from "@/components/empty-state";
import { hasRole, requireViewer } from "@/modules/auth/session";
import { getMySeller } from "@/modules/seller/queries";
import { ShopOpenToggle } from "./shop-open-toggle";

// Server-side role check. The proxy only ensures the user is signed in.
export default async function SellerLayout({ children }: LayoutProps<"/seller">) {
  const viewer = await requireViewer("/seller");
  if (!hasRole(viewer, "seller")) return <AccessDenied area="seller workspace" />;

  const seller = await getMySeller(viewer.id);
  if (!seller) {
    return (
      <EmptyState title="Your shop isn't linked yet">
        The Kuncolim team will link your account to your shop. Contact them if this takes long.
      </EmptyState>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white px-4 py-3">
        <div>
          <p className="text-lg font-bold">{seller.name}</p>
          <p className="text-sm text-muted">
            {seller.kind === "restaurant"
              ? "Food Court restaurant"
              : `Mart · ${seller.department ?? "No department"}`}
          </p>
        </div>
        <ShopOpenToggle open={seller.isOpen} />
      </div>
      {/* Runs, Orders and Pickup tabs arrive with Phases 4–5. */}
      <nav aria-label="Seller sections" className="flex gap-2">
        <Link
          href="/seller/inventory"
          className="flex min-h-11 items-center rounded-xl bg-[#172918] px-4 text-sm font-semibold text-white"
        >
          Inventory
        </Link>
      </nav>
      {children}
    </div>
  );
}
