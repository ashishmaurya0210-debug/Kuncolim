import "server-only";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Category, Department, MenuTag, OptionGroup, Product, SellerSummary } from "./types";

type Row = Record<string, unknown>;

const SELLER_COLUMNS =
  "id, kind, name, slug, description, location_label, distance_m, rating, illustration, image_url, is_open";
const PRODUCT_COLUMNS =
  "id, seller_id, category_id, name, description, pack_size, price_paise, diet, illustration, image_url, is_popular, sort_order, inventory(stock_mode, on_hand, reserved, approved, is_available), option_groups(id), product_menu_tags(menu_tags(slug))";

function toSeller(r: Row): SellerSummary {
  return {
    id: r.id as string,
    kind: r.kind as SellerSummary["kind"],
    name: r.name as string,
    slug: r.slug as string,
    description: (r.description as string) ?? null,
    locationLabel: (r.location_label as string) ?? null,
    distanceM: (r.distance_m as number) ?? null,
    rating: r.rating == null ? null : Number(r.rating),
    illustration: (r.illustration as string) ?? null,
    imageUrl: (r.image_url as string) ?? null,
    isOpen: Boolean(r.is_open),
  };
}

function one<T>(v: T | T[] | null | undefined): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
}

export function toProduct(r: Row): Product {
  const inv = one(r.inventory as Row | Row[] | null);
  const tracked = inv?.stock_mode === "tracked";
  const free = inv ? Number(inv.on_hand) - Number(inv.reserved) - Number(inv.approved) : 0;
  const available = Boolean(inv?.is_available) && (!tracked || free > 0);
  const tags = (r.product_menu_tags as Row[] | null) ?? [];
  return {
    id: r.id as string,
    sellerId: r.seller_id as string,
    categoryId: (r.category_id as string) ?? null,
    name: r.name as string,
    description: (r.description as string) ?? null,
    packSize: (r.pack_size as string) ?? null,
    pricePaise: Number(r.price_paise),
    diet: (r.diet as Product["diet"]) ?? null,
    illustration: (r.illustration as string) ?? null,
    imageUrl: (r.image_url as string) ?? null,
    isPopular: Boolean(r.is_popular),
    available,
    freeQty: tracked ? Math.max(0, free) : null,
    hasOptions: ((r.option_groups as Row[] | null) ?? []).length > 0,
    tagSlugs: tags
      .map((t) => one(t.menu_tags as Row | Row[] | null)?.slug as string | undefined)
      .filter((s): s is string => Boolean(s)),
  };
}

/** Mart departments in order, each with its single active seller (pilot rule). */
async function getDepartmentsUncached(marketId: string): Promise<Department[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("departments")
    .select(
      `id, name, slug, illustration, image_url, department_assignments(active, sellers(${SELLER_COLUMNS}, status))`,
    )
    .eq("market_id", marketId)
    .order("sort_order");
  if (error) throw error;
  return (data ?? []).map((d: Row) => {
    const assignment = ((d.department_assignments as Row[]) ?? []).find((a) => a.active);
    const seller = assignment ? one(assignment.sellers as Row | Row[] | null) : null;
    return {
      id: d.id as string,
      name: d.name as string,
      slug: d.slug as string,
      illustration: (d.illustration as string) ?? null,
      imageUrl: (d.image_url as string) ?? null,
      seller: seller && seller.status === "active" ? toSeller(seller) : null,
    };
  });
}

/** Once per request (React cache), so layouts and pages share one lookup. */
export const getDepartments = cache(getDepartmentsUncached);

export async function getSellerCategories(sellerId: string): Promise<Category[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("categories")
    .select("id, name, slug, image_url")
    .eq("seller_id", sellerId)
    .order("sort_order");
  if (error) throw error;
  return (data ?? []).map((c: Row) => ({
    id: c.id as string,
    name: c.name as string,
    slug: c.slug as string,
    imageUrl: (c.image_url as string) ?? null,
  }));
}

/** Active products of one seller that shoppers may see (RLS hides the rest). */
export async function getSellerProducts(sellerId: string): Promise<Product[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_COLUMNS)
    .eq("seller_id", sellerId)
    .eq("active", true)
    .order("sort_order");
  if (error) throw error;
  return (data ?? []).map(toProduct);
}

export async function getMenuTags(marketId: string): Promise<MenuTag[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("menu_tags")
    .select("id, name, slug, illustration, image_url")
    .eq("market_id", marketId)
    .order("sort_order");
  if (error) throw error;
  return (data ?? []).map((t: Row) => ({
    id: t.id as string,
    name: t.name as string,
    slug: t.slug as string,
    illustration: (t.illustration as string) ?? null,
    imageUrl: (t.image_url as string) ?? null,
  }));
}

export type RestaurantListing = SellerSummary & {
  matchingDishes: string[];
  /** Names of the menu tags this restaurant serves, in tag order ("Pizza · Burgers"). */
  tagNames: string[];
};

/**
 * Restaurants; with a tag, only those offering a matching dish (brief §05).
 * With a search, only those whose name or a dish name matches.
 */
export async function getRestaurants(
  marketId: string,
  tagSlug: string | null,
  query = "",
): Promise<RestaurantListing[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("sellers")
    .select(
      `${SELLER_COLUMNS}, products(name, active, sort_order, product_menu_tags(menu_tags(slug, name, sort_order)))`,
    )
    .eq("market_id", marketId)
    .eq("kind", "restaurant")
    .eq("status", "active");
  if (error) throw error;
  return (data ?? [])
    .map((r: Row) => {
      const products = ((r.products as Row[]) ?? [])
        .filter((p) => p.active)
        .sort((a, b) => Number(a.sort_order) - Number(b.sort_order));
      const tagsOf = (p: Row) =>
        ((p.product_menu_tags as Row[]) ?? [])
          .map((t) => one(t.menu_tags as Row | Row[] | null))
          .filter((t): t is Row => Boolean(t));
      const q = query.trim().toLowerCase();
      const nameMatches = q !== "" && String(r.name).toLowerCase().includes(q);
      const matching = products.filter(
        (p) =>
          (!tagSlug || tagsOf(p).some((t) => t.slug === tagSlug)) &&
          (!q || nameMatches || String(p.name).toLowerCase().includes(q)),
      );
      const tagMap = new Map<string, number>();
      products.flatMap(tagsOf).forEach((t) => tagMap.set(t.name as string, Number(t.sort_order)));
      const tagNames = [...tagMap.entries()].sort((a, b) => a[1] - b[1]).map(([n]) => n);
      return {
        ...toSeller(r),
        matchingDishes: matching.map((p) => p.name as string),
        tagNames,
      };
    })
    .filter((r) => (!tagSlug && !query.trim()) || r.matchingDishes.length > 0);
}

export async function getSellerBySlug(
  marketId: string,
  slug: string,
  kind: SellerSummary["kind"],
): Promise<SellerSummary | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("sellers")
    .select(SELLER_COLUMNS)
    .eq("market_id", marketId)
    .eq("slug", slug)
    .eq("kind", kind)
    .eq("status", "active")
    .maybeSingle();
  if (error) throw error;
  return data ? toSeller(data) : null;
}

export async function getProductWithOptions(
  productId: string,
): Promise<{ product: Product; groups: OptionGroup[] } | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("products")
    .select(
      `${PRODUCT_COLUMNS}, active, option_groups_full:option_groups(id, name, min_select, max_select, sort_order, option_values(id, name, price_delta_paise, is_default, sort_order, active))`,
    )
    .eq("id", productId)
    .maybeSingle();
  if (error) throw error;
  if (!data || !data.active) return null;
  const groups = ((data.option_groups_full as Row[]) ?? [])
    .sort((a, b) => Number(a.sort_order) - Number(b.sort_order))
    .map((g) => ({
      id: g.id as string,
      name: g.name as string,
      minSelect: Number(g.min_select),
      maxSelect: Number(g.max_select),
      values: ((g.option_values as Row[]) ?? [])
        .filter((v) => v.active)
        .sort((a, b) => Number(a.sort_order) - Number(b.sort_order))
        .map((v) => ({
          id: v.id as string,
          name: v.name as string,
          priceDeltaPaise: Number(v.price_delta_paise),
          isDefault: Boolean(v.is_default),
        })),
    }));
  return { product: toProduct(data), groups };
}

/** Product ids the user has saved. */
async function getSavedProductIdsUncached(userId: string): Promise<Set<string>> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("saved_items").select("product_id").eq("user_id", userId);
  return new Set((data ?? []).map((r) => r.product_id as string));
}

/** Once per request (React cache), so layouts and pages share one lookup. */
export const getSavedProductIds = cache(getSavedProductIdsUncached);
