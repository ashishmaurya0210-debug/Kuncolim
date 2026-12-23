import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { pickNextRun, toRunSummary } from "./logic";
import type { OpenRun, RunSummary } from "./types";

type RunRow = {
  id: string;
  seller_id: string;
  cutoff_at: string;
  delivery_start_at: string;
  delivery_end_at: string;
  min_value_paise: number;
  confirmed_value_paise: number;
  run_drop_points: { drop_point_id: string }[];
};

function toOpenRun(r: RunRow): OpenRun {
  return {
    id: r.id,
    sellerId: r.seller_id,
    cutoffAt: new Date(r.cutoff_at),
    deliveryStartAt: new Date(r.delivery_start_at),
    deliveryEndAt: new Date(r.delivery_end_at),
    minimumPaise: Number(r.min_value_paise),
    confirmedPaise: Number(r.confirmed_value_paise),
    dropPointIds: r.run_drop_points.map((d) => d.drop_point_id),
  };
}

/** Runs still taking orders (cutoff ahead, measured now), earliest cutoff first. */
export async function getOpenRuns(
  marketId: string,
  sellerIds?: readonly string[],
): Promise<OpenRun[]> {
  if (sellerIds && sellerIds.length === 0) return [];
  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("delivery_runs")
    .select(
      "id, seller_id, cutoff_at, delivery_start_at, delivery_end_at, min_value_paise, confirmed_value_paise, run_drop_points(drop_point_id)",
    )
    .eq("market_id", marketId)
    .eq("status", "open")
    .gt("cutoff_at", new Date().toISOString())
    .order("cutoff_at");
  if (sellerIds) query = query.in("seller_id", [...sellerIds]);
  const { data, error } = await query;
  if (error) throw error;
  return ((data ?? []) as RunRow[]).map(toOpenRun);
}

/** Card summary per seller: next open run serving the shopper's pickup point. */
export async function getRunSummaries(
  marketId: string,
  sellerIds: readonly string[],
  dropPointId: string | null,
  timeZone: string,
): Promise<Map<string, RunSummary>> {
  const runs = await getOpenRuns(marketId, sellerIds);
  const now = new Date();
  const bySeller = new Map<string, OpenRun[]>();
  for (const r of runs) bySeller.set(r.sellerId, [...(bySeller.get(r.sellerId) ?? []), r]);
  const out = new Map<string, RunSummary>();
  for (const [sellerId, list] of bySeller) {
    const next = pickNextRun(list, dropPointId, now);
    if (next) out.set(sellerId, toRunSummary(next, now, timeZone));
  }
  return out;
}
