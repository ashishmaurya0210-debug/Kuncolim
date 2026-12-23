import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toSuborder, type SuborderView } from "@/modules/orders/queries";

type Row = Record<string, unknown>;

export type ScheduleView = {
  id: string;
  days: number[];
  cutoff: string; // "HH:MM"
  start: string;
  end: string;
  minimumPaise: number;
  active: boolean;
  dropPointIds: string[];
};

export type AdminDropPoint = { id: string; name: string; active: boolean; sortOrder: number };

const hhmm = (t: unknown) => String(t ?? "").slice(0, 5);

/** Schedules of one shop (RLS: that shop's members and admins). */
export async function getSchedules(sellerId: string): Promise<ScheduleView[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("run_schedules")
    .select(
      "id, days_of_week, cutoff_time, delivery_start, delivery_end, min_value_paise, active, created_at, run_schedule_drop_points(drop_point_id)",
    )
    .eq("seller_id", sellerId)
    .order("active", { ascending: false })
    .order("cutoff_time");
  if (error) throw error;
  return ((data ?? []) as Row[]).map((s) => ({
    id: s.id as string,
    days: (s.days_of_week as number[]) ?? [],
    cutoff: hhmm(s.cutoff_time),
    start: hhmm(s.delivery_start),
    end: hhmm(s.delivery_end),
    minimumPaise: Number(s.min_value_paise),
    active: Boolean(s.active),
    dropPointIds: ((s.run_schedule_drop_points as Row[]) ?? []).map(
      (d) => d.drop_point_id as string,
    ),
  }));
}

/** All pickup points, including switched-off ones (admins see all through RLS). */
export async function getAllDropPoints(marketId: string): Promise<AdminDropPoint[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("drop_points")
    .select("id, name, active, sort_order")
    .eq("market_id", marketId)
    .order("sort_order")
    .order("name");
  if (error) throw error;
  return ((data ?? []) as Row[]).map((d) => ({
    id: d.id as string,
    name: d.name as string,
    active: Boolean(d.active),
    sortOrder: Number(d.sort_order),
  }));
}

export async function getDeliverySettings(
  marketId: string,
): Promise<{ bookingDays: number; minCutoffGapMinutes: number }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_delivery_settings", { p_market_id: marketId });
  if (error) throw error;
  const v = (data ?? {}) as { booking_days?: number; min_cutoff_gap_minutes?: number };
  return {
    bookingDays: Number(v.booking_days ?? 2),
    minCutoffGapMinutes: Number(v.min_cutoff_gap_minutes ?? 30),
  };
}

export type SellerRunView = {
  id: string;
  status: string;
  cutoffAt: Date;
  deliveryStartAt: Date;
  deliveryEndAt: Date;
  minimumPaise: number;
  confirmedPaise: number;
  dropPointNames: string[];
  suborders: SuborderView[];
};

/**
 * A shop's runs from today on, each with its orders (no PINs: pickup credentials are never
 * readable by sellers or admins).
 */
export async function getSellerRuns(sellerId: string, fromDate: string): Promise<SellerRunView[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("delivery_runs")
    .select(
      "id, status, cutoff_at, delivery_start_at, delivery_end_at, min_value_paise, confirmed_value_paise, run_drop_points(drop_points(name, sort_order)), suborders(id, code, status, fallback, gross_paise, discount_paise, net_paise, advance_paise, cod_paise, cancelled_at, sellers(id, name, illustration), drop_points(name), delivery_runs(cutoff_at, delivery_start_at, delivery_end_at), order_items(id, name, pack_size, options, quantity, unit_price_paise, line_total_paise, status))",
    )
    .eq("seller_id", sellerId)
    .gte("run_date", fromDate)
    .order("delivery_start_at")
    .limit(30);
  if (error) throw error;
  return ((data ?? []) as Row[]).map((r) => ({
    id: r.id as string,
    status: r.status as string,
    cutoffAt: new Date(r.cutoff_at as string),
    deliveryStartAt: new Date(r.delivery_start_at as string),
    deliveryEndAt: new Date(r.delivery_end_at as string),
    minimumPaise: Number(r.min_value_paise),
    confirmedPaise: Number(r.confirmed_value_paise),
    dropPointNames: ((r.run_drop_points as Row[]) ?? [])
      .map((x) => (Array.isArray(x.drop_points) ? x.drop_points[0] : x.drop_points) as Row)
      .filter(Boolean)
      .sort((a, b) => Number(a.sort_order) - Number(b.sort_order))
      .map((d) => d.name as string),
    suborders: ((r.suborders as Row[]) ?? [])
      .map(toSuborder)
      .sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true })),
  }));
}
