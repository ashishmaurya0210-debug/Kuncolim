import "server-only";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toProduct } from "@/modules/catalogue/queries";
import type { Product } from "@/modules/catalogue/types";

type Row = Record<string, unknown>;

export type CartLine = {
  id: string;
  quantity: number;
  product: Product;
  options: { id: string; name: string; priceDeltaPaise: number }[];
  unitPricePaise: number;
  lineTotalPaise: number;
};

export type CartSellerGroup = {
  seller: {
    id: string;
    name: string;
    kind: "mart" | "restaurant";
    illustration: string | null;
    isOpen: boolean;
  };
  lines: CartLine[];
  subtotalPaise: number;
};

export type CartSummary = {
  groups: CartSellerGroup[];
  itemCount: number;
  totalPaise: number;
  /** Quantity per product for items without options (drives Add/stepper on cards). */
  simpleQuantities: Record<string, { itemId: string; quantity: number }>;
};

export const EMPTY_CART: CartSummary = {
  groups: [],
  itemCount: 0,
  totalPaise: 0,
  simpleQuantities: {},
};

/** The signed-in user's cart, priced from current catalogue data (never stored prices). */
async function getCartUncached(userId: string | null): Promise<CartSummary> {
  if (!userId) return EMPTY_CART;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("cart_items")
    .select(
      "id, quantity, option_value_ids, created_at, products(id, seller_id, category_id, name, description, pack_size, price_paise, diet, illustration, image_url, is_popular, sort_order, inventory(stock_mode, on_hand, reserved, approved, is_available), option_groups(id, option_values(id, name, price_delta_paise)), product_menu_tags(menu_tags(slug)), sellers(id, name, kind, illustration, is_open))",
    )
    .eq("user_id", userId)
    .order("created_at");
  if (error) throw error;

  const groups = new Map<string, CartSellerGroup>();
  const simpleQuantities: CartSummary["simpleQuantities"] = {};
  let itemCount = 0;
  let totalPaise = 0;

  for (const row of (data ?? []) as Row[]) {
    const p = (Array.isArray(row.products) ? row.products[0] : row.products) as Row | null;
    if (!p) continue;
    const seller = (Array.isArray(p.sellers) ? p.sellers[0] : p.sellers) as Row;
    const product = toProduct(p);
    const chosen = new Set((row.option_value_ids as string[]) ?? []);
    const options = ((p.option_groups as Row[]) ?? [])
      .flatMap((g) => (g.option_values as Row[]) ?? [])
      .filter((v) => chosen.has(v.id as string))
      .map((v) => ({
        id: v.id as string,
        name: v.name as string,
        priceDeltaPaise: Number(v.price_delta_paise),
      }));
    const unit = product.pricePaise + options.reduce((s, o) => s + o.priceDeltaPaise, 0);
    const quantity = Number(row.quantity);
    const line: CartLine = {
      id: row.id as string,
      quantity,
      product,
      options,
      unitPricePaise: unit,
      lineTotalPaise: unit * quantity,
    };

    const key = seller.id as string;
    if (!groups.has(key)) {
      groups.set(key, {
        seller: {
          id: key,
          name: seller.name as string,
          kind: seller.kind as "mart" | "restaurant",
          illustration: (seller.illustration as string) ?? null,
          isOpen: Boolean(seller.is_open),
        },
        lines: [],
        subtotalPaise: 0,
      });
    }
    const g = groups.get(key)!;
    g.lines.push(line);
    g.subtotalPaise += line.lineTotalPaise;
    itemCount += quantity;
    totalPaise += line.lineTotalPaise;
    if (chosen.size === 0) simpleQuantities[product.id] = { itemId: line.id, quantity };
  }

  // Mart sellers first, then the restaurant.
  const ordered = [...groups.values()].sort(
    (a, b) => Number(a.seller.kind === "restaurant") - Number(b.seller.kind === "restaurant"),
  );
  return { groups: ordered, itemCount, totalPaise, simpleQuantities };
}

/** Once per request (React cache), so layouts and pages share one lookup. */
export const getCart = cache(getCartUncached);
