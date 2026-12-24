import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { ProductCard } from "@/components/shop/product-card";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireViewer } from "@/modules/auth/session";
import { toProduct } from "@/modules/catalogue/queries";
import { getShopContext } from "@/modules/shop/context";

export const metadata: Metadata = { title: "Saved items" };

export default async function SavedPage() {
  await requireViewer("/saved");
  const { viewer, cart, saved } = await getShopContext();
  const supabase = await createSupabaseServerClient();
  const ids = [...saved];
  const { data } = ids.length
    ? await supabase
        .from("products")
        .select(
          "id, seller_id, category_id, name, description, pack_size, price_paise, diet, illustration, image_url, is_popular, sort_order, inventory(stock_mode, on_hand, reserved, approved, is_available), option_groups(id), product_menu_tags(menu_tags(slug)), sellers(slug, kind, is_open)",
        )
        .in("id", ids)
    : { data: [] };

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Saved items</h1>
      {!viewer || (data ?? []).length === 0 ? (
        <EmptyState title="Nothing saved yet">
          Tap the heart on any item to save it.{" "}
          <Link href="/mart" className="font-semibold text-action underline">
            Browse Mart
          </Link>
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-4">
          {(data ?? []).map((row) => {
            const p = toProduct(row);
            const seller = (Array.isArray(row.sellers) ? row.sellers[0] : row.sellers) as {
              slug: string;
              kind: string;
              is_open: boolean;
            } | null;
            return (
              <li key={p.id}>
                <ProductCard
                  product={p}
                  saved
                  cartItemId={cart.simpleQuantities[p.id]?.itemId ?? null}
                  quantity={cart.simpleQuantities[p.id]?.quantity ?? 0}
                  customiseHref={
                    p.hasOptions && seller?.kind === "restaurant"
                      ? `/food/${seller.slug}/${p.id}`
                      : null
                  }
                  shopOpen={Boolean(seller?.is_open)}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
