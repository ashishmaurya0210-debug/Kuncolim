import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PICKUP_COOKIE } from "./constants";

export type DropPoint = { id: string; name: string };

/** Active pickup points for a market, in display order (admin-managed data). */
async function getDropPointsUncached(marketId: string): Promise<DropPoint[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("drop_points")
    .select("id, name")
    .eq("market_id", marketId)
    .eq("active", true)
    .order("sort_order")
    .order("name");
  if (error) throw error;
  return (data ?? []) as DropPoint[];
}

/** Once per request (React cache), so layouts and pages share one lookup. */
export const getDropPoints = cache(getDropPointsUncached);

/** The shopper's chosen pickup point, falling back to the first one. */
export async function getSelectedDropPoint(points: DropPoint[]): Promise<DropPoint | null> {
  const id = (await cookies()).get(PICKUP_COOKIE)?.value;
  return points.find((p) => p.id === id) ?? points[0] ?? null;
}
