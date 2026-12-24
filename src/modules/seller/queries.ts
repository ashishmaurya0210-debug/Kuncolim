import "server-only";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Category, MenuTag } from "@/modules/catalogue/types";

type Row = Record<string, unknown>;

export type MySeller = {
  id: string;
  marketId: string;
  kind: "mart" | "restaurant";
  name: string;
  slug: string;
  isOpen: boolean;
  status: string;
  department: string | null;
};

/** The shop this signed-in seller belongs to (pilot: one shop per seller account). */
async function getMySellerUncached(userId: string): Promise<MySeller | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("seller_memberships")
    .select(
      "sellers(id, market_id, kind, name, slug, is_open, status, department_assignments(active, departments(name)))",
    )
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  const s = (Array.isArray(data?.sellers) ? data?.sellers[0] : data?.sellers) as Row | undefined;
  if (!s) return null;
  const assignment = ((s.department_assignments as Row[]) ?? []).find((a) => a.active);
  const dept = assignment
    ? Array.isArray(assignment.departments)
      ? assignment.departments[0]
      : assignment.departments
    : null;
  return {
    id: s.id as string,
    marketId: s.market_id as string,
    kind: s.kind as MySeller["kind"],
    name: s.name as string,
    slug: s.slug as string,
    isOpen: Boolean(s.is_open),
    status: s.status as string,
    department: ((dept as Row | null)?.name as string) ?? null,
  };
}

/** Once per request (React cache), so layouts and pages share one lookup. */
export const getMySeller = cache(getMySellerUncached);

export type InventoryRow = {
  productId: string;
  name: string;
  packSize: string | null;
  pricePaise: number;
  illustration: string | null;
  imageUrl: string | null;
  barcode: string | null;
  active: boolean;
  categoryName: string | null;
  stockMode: "tracked" | "simple";
  onHand: number;
  reserved: number;
  approved: number;
  free: number;
  isAvailable: boolean;
};

export async function getInventory(sellerId: string, search: string): Promise<InventoryRow[]> {
  const supabase = await createSupabaseServerClient();
  let q = supabase
    .from("products")
    .select(
      "id, name, pack_size, price_paise, illustration, image_url, barcode, active, sort_order, categories(name), inventory(stock_mode, on_hand, reserved, approved, is_available)",
    )
    .eq("seller_id", sellerId)
    .order("active", { ascending: false })
    .order("sort_order");
  if (search) {
    const safe = search.replace(/[%_,()]/g, " ").trim();
    q =
      /^[0-9A-Za-z-]{4,32}$/.test(safe) && /\d{4,}/.test(safe)
        ? q.or(`barcode.eq.${safe},name.ilike.%${safe}%`)
        : q.ilike("name", `%${safe}%`);
  }
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map((r: Row) => {
    const inv = (Array.isArray(r.inventory) ? r.inventory[0] : r.inventory) as Row | null;
    const cat = (Array.isArray(r.categories) ? r.categories[0] : r.categories) as Row | null;
    const onHand = Number(inv?.on_hand ?? 0);
    const reserved = Number(inv?.reserved ?? 0);
    const approved = Number(inv?.approved ?? 0);
    return {
      productId: r.id as string,
      name: r.name as string,
      packSize: (r.pack_size as string) ?? null,
      pricePaise: Number(r.price_paise),
      illustration: (r.illustration as string) ?? null,
      imageUrl: (r.image_url as string) ?? null,
      barcode: (r.barcode as string) ?? null,
      active: Boolean(r.active),
      categoryName: (cat?.name as string) ?? null,
      stockMode: (inv?.stock_mode as InventoryRow["stockMode"]) ?? "simple",
      onHand,
      reserved,
      approved,
      free: Math.max(0, onHand - reserved - approved),
      isAvailable: Boolean(inv?.is_available),
    };
  });
}

export async function findProductIdByBarcode(
  sellerId: string,
  barcode: string,
): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("products")
    .select("id")
    .eq("seller_id", sellerId)
    .eq("barcode", barcode)
    .maybeSingle();
  return (data?.id as string) ?? null;
}

export type EditableProduct = {
  id: string;
  name: string;
  description: string | null;
  packSize: string | null;
  pricePaise: number;
  barcode: string | null;
  categoryId: string | null;
  diet: "veg" | "non_veg" | "egg" | null;
  illustration: string | null;
  imageUrl: string | null;
  isPopular: boolean;
  active: boolean;
  perishable: boolean;
  stockMode: "tracked" | "simple";
  onHand: number;
  reserved: number;
  approved: number;
  isAvailable: boolean;
  tagIds: string[];
};

export async function getEditableProduct(
  sellerId: string,
  productId: string,
): Promise<EditableProduct | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("products")
    .select(
      "id, seller_id, name, description, pack_size, price_paise, barcode, category_id, diet, illustration, image_url, is_popular, active, perishable, inventory(stock_mode, on_hand, reserved, approved, is_available), product_menu_tags(menu_tag_id)",
    )
    .eq("id", productId)
    .eq("seller_id", sellerId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const inv = (Array.isArray(data.inventory) ? data.inventory[0] : data.inventory) as Row | null;
  return {
    id: data.id,
    name: data.name,
    description: data.description,
    packSize: data.pack_size,
    pricePaise: Number(data.price_paise),
    barcode: data.barcode,
    categoryId: data.category_id,
    diet: data.diet,
    illustration: data.illustration,
    imageUrl: data.image_url,
    isPopular: data.is_popular,
    active: data.active,
    perishable: Boolean(data.perishable),
    stockMode: (inv?.stock_mode as EditableProduct["stockMode"]) ?? "simple",
    onHand: Number(inv?.on_hand ?? 0),
    reserved: Number(inv?.reserved ?? 0),
    approved: Number(inv?.approved ?? 0),
    isAvailable: Boolean(inv?.is_available ?? true),
    tagIds: ((data.product_menu_tags as Row[]) ?? []).map((t) => t.menu_tag_id as string),
  };
}

export async function getSellerFormOptions(
  seller: MySeller,
): Promise<{ categories: Category[]; tags: MenuTag[] }> {
  const supabase = await createSupabaseServerClient();
  const [cats, tags] = await Promise.all([
    supabase
      .from("categories")
      .select("id, name, slug")
      .eq("seller_id", seller.id)
      .order("sort_order"),
    seller.kind === "restaurant"
      ? supabase
          .from("menu_tags")
          .select("id, name, slug, illustration")
          .eq("market_id", seller.marketId)
          .order("sort_order")
      : Promise.resolve({ data: [] as MenuTag[] }),
  ]);
  return { categories: (cats.data ?? []) as Category[], tags: (tags.data ?? []) as MenuTag[] };
}
