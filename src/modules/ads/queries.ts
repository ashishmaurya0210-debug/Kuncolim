import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Ad, AdPlacement } from "./types";

type Row = Record<string, unknown>;

const COLUMNS =
  "id, placement, title, subtitle, cta_label, link_path, image_url, active, starts_at, ends_at";

function toAd(r: Row): Ad {
  return {
    id: r.id as string,
    placement: r.placement as AdPlacement,
    title: r.title as string,
    subtitle: (r.subtitle as string) ?? null,
    ctaLabel: (r.cta_label as string) ?? null,
    linkPath: (r.link_path as string) ?? null,
    imageUrl: (r.image_url as string) ?? null,
    active: Boolean(r.active),
    startsAt: (r.starts_at as string) ?? null,
    endsAt: (r.ends_at as string) ?? null,
  };
}

/**
 * The ad to show on a shopping page, or null. "Live" (turned on and inside its dates)
 * is decided in the database by RLS for shoppers; the filters here also keep admins,
 * who can read every ad, from seeing drafts on the storefront.
 */
export async function getLiveAd(marketId: string, placement: AdPlacement): Promise<Ad | null> {
  const supabase = await createSupabaseServerClient();
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("ads")
    .select(COLUMNS)
    .eq("market_id", marketId)
    .eq("placement", placement)
    .eq("active", true)
    .or(`starts_at.is.null,starts_at.lte.${now}`)
    .or(`ends_at.is.null,ends_at.gt.${now}`)
    .order("sort_order")
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) return null; // An ad must never break a shopping page.
  return data?.[0] ? toAd(data[0]) : null;
}

/** All ads of a market for the admin screen (RLS: admins only). */
export async function listAds(marketId: string): Promise<Ad[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("ads")
    .select(COLUMNS)
    .eq("market_id", marketId)
    .order("placement")
    .order("sort_order")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(toAd);
}
