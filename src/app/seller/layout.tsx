import { AccessDenied } from "@/components/access-denied";
import { EmptyState } from "@/components/empty-state";
import { getSessionUserId, hasRole, requireViewer } from "@/modules/auth/session";
import { getMySeller } from "@/modules/seller/queries";
import { SellerNav } from "./seller-nav";
import { ShopOpenToggle } from "./shop-open-toggle";

// Server-side role check. The proxy only ensures the user is signed in.
export default async function SellerLayout({ children }: LayoutProps<"/seller">) {
  // Viewer and shop are read together (once per request, shared with the page).
  const userId = await getSessionUserId();
  const [viewer, seller] = await Promise.all([
    requireViewer("/seller"),
    userId ? getMySeller(userId) : Promise.resolve(null),
  ]);
  if (!hasRole(viewer, "seller")) return <AccessDenied area="seller workspace" />;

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
        {/* Remounts when the saved value changes elsewhere (another phone, an admin). */}
        <ShopOpenToggle key={String(seller.isOpen)} open={seller.isOpen} />
      </div>
      <SellerNav stockLabel={seller.kind === "restaurant" ? "Menu" : "Stock"} />
      {children}
    </div>
  );
}
