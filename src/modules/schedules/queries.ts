import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  MARKET_SETTING_FIELDS,
  type MarketSettingKey,
  type MarketSettings,
} from "@/modules/fulfilment/logic";
import { SUBORDER_COLUMNS, toSuborder, type SuborderView } from "@/modules/orders/queries";
import { addDays } from "@/modules/runs/logic";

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

/** Market settings shown and edited by admins; checkout shows the cancellation terms from them. */
export async function getDeliverySettings(
  marketId: string,
): Promise<MarketSettings & { bookingDays: number; minCutoffGapMinutes: number }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_delivery_settings", { p_market_id: marketId });
  if (error) throw error;
  const v = (data ?? {}) as Partial<Record<MarketSettingKey, number>>;
  const settings = Object.fromEntries(
    MARKET_SETTING_FIELDS.map((f) => [f.key, Number(v[f.key] ?? f.min)]),
  ) as MarketSettings;
  return {
    ...settings,
    bookingDays: settings.booking_days,
    minCutoffGapMinutes: settings.min_cutoff_gap_minutes,
  };
}

export type SellerRunView = {
  id: string;
  status: string;
  runDate: string;
  cutoffAt: Date;
  deliveryStartAt: Date;
  deliveryEndAt: Date;
  minimumPaise: number;
  confirmedPaise: number;
  totalAtCutoffPaise: number | null;
  mustGo: boolean;
  decision: "pack" | "deliver_anyway" | "move" | null;
  decidedVia: "seller" | "admin" | null;
  dropPointNames: string[];
  dropPoints: { id: string; name: string; arrivedAt: Date | null }[];
  suborders: SuborderView[];
};

const RUN_COLUMNS = `id, status, run_date, cutoff_at, delivery_start_at, delivery_end_at, min_value_paise, confirmed_value_paise, total_at_cutoff_paise, must_go, decision, decided_via, run_drop_points(drop_point_id, arrived_at, drop_points(name, sort_order)), suborders(${SUBORDER_COLUMNS})`;

function toRun(r: Row): SellerRunView {
  const points = ((r.run_drop_points as Row[]) ?? [])
    .map((x) => ({
      id: x.drop_point_id as string,
      arrivedAt: x.arrived_at ? new Date(x.arrived_at as string) : null,
      point: (Array.isArray(x.drop_points) ? x.drop_points[0] : x.drop_points) as Row | null,
    }))
    .filter((x) => x.point)
    .sort((a, b) => Number(a.point!.sort_order) - Number(b.point!.sort_order))
    .map((x) => ({ id: x.id, name: x.point!.name as string, arrivedAt: x.arrivedAt }));
  return {
    id: r.id as string,
    status: r.status as string,
    runDate: r.run_date as string,
    cutoffAt: new Date(r.cutoff_at as string),
    deliveryStartAt: new Date(r.delivery_start_at as string),
    deliveryEndAt: new Date(r.delivery_end_at as string),
    minimumPaise: Number(r.min_value_paise),
    confirmedPaise: Number(r.confirmed_value_paise),
    totalAtCutoffPaise: r.total_at_cutoff_paise == null ? null : Number(r.total_at_cutoff_paise),
    mustGo: Boolean(r.must_go),
    decision: (r.decision as SellerRunView["decision"]) ?? null,
    decidedVia: (r.decided_via as SellerRunView["decidedVia"]) ?? null,
    dropPointNames: points.map((p) => p.name),
    dropPoints: points,
    suborders: ((r.suborders as Row[]) ?? [])
      .map(toSuborder)
      .sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true })),
  };
}

/**
 * A shop's runs from today on (and any older run still waiting for its decision), each with
 * its orders. No PINs: pickup credentials are never readable by sellers or admins.
 */
export async function getSellerRuns(
  sellerId: string,
  fromDate: string,
  /** Also return confirmed deliveries from earlier days (orders still not collected). */
  opts: { keepConfirmed?: boolean } = {},
): Promise<SellerRunView[]> {
  const supabase = await createSupabaseServerClient();
  const statuses = opts.keepConfirmed ? "awaiting_decision,confirmed" : "awaiting_decision";
  const { data, error } = await supabase
    .from("delivery_runs")
    .select(RUN_COLUMNS)
    .eq("seller_id", sellerId)
    .or(`run_date.gte.${fromDate},status.in.(${statuses})`)
    .order("delivery_start_at")
    .limit(40);
  if (error) throw error;
  return ((data ?? []) as Row[]).map(toRun);
}

/** One delivery of any shop, for the admin's Today page. */
export type DayDelivery = {
  id: string;
  sellerName: string;
  sellerSlug: string;
  status: string;
  decision: string | null;
  cutoffAt: Date;
  deliveryStartAt: Date;
  deliveryEndAt: Date;
  minimumPaise: number;
  totalPaise: number;
  liveOrders: number;
  collected: number;
  dropPointNames: string[];
};

/** Every shop's deliveries on one day (admins: their market), soonest first. */
export async function getDeliveriesForDay(marketId: string, date: string): Promise<DayDelivery[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("delivery_runs")
    .select(
      "id, status, decision, cutoff_at, delivery_start_at, delivery_end_at, min_value_paise, confirmed_value_paise, total_at_cutoff_paise, sellers(name, slug), run_drop_points(drop_points(name, sort_order)), suborders(status)",
    )
    .eq("market_id", marketId)
    .eq("run_date", date)
    .order("delivery_start_at");
  if (error) throw error;
  return ((data ?? []) as unknown as Row[]).map((r) => {
    const seller = (Array.isArray(r.sellers) ? r.sellers[0] : r.sellers) as Row | null;
    const orders = ((r.suborders as Row[]) ?? []).map((s) => String(s.status));
    const points = ((r.run_drop_points as Row[]) ?? [])
      .map((x) => (Array.isArray(x.drop_points) ? x.drop_points[0] : x.drop_points) as Row | null)
      .filter((p): p is Row => Boolean(p?.name))
      .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
      .map((p) => String(p.name));
    return {
      id: String(r.id),
      sellerName: String(seller?.name ?? "Shop"),
      sellerSlug: String(seller?.slug ?? ""),
      status: String(r.status),
      decision: (r.decision as string) ?? null,
      cutoffAt: new Date(r.cutoff_at as string),
      deliveryStartAt: new Date(r.delivery_start_at as string),
      deliveryEndAt: new Date(r.delivery_end_at as string),
      minimumPaise: Number(r.min_value_paise),
      totalPaise: Number(r.total_at_cutoff_paise ?? r.confirmed_value_paise ?? 0),
      liveOrders: orders.filter((s) => ["confirmed", "approved", "ready"].includes(s)).length,
      collected: orders.filter((s) => s === "collected").length,
      dropPointNames: points,
    };
  });
}

// Only deliveries that had at least one order.
const RUN_WITH_ORDERS_COLUMNS = RUN_COLUMNS.replace(
  `suborders(${SUBORDER_COLUMNS})`,
  `suborders!inner(${SUBORDER_COLUMNS})`,
);

/**
 * History page: a shop's deliveries that had orders in the `days` days before `before`
 * ("YYYY-MM-DD", not included), newest first, and whether anything older exists.
 */
export async function getSellerHistory(
  sellerId: string,
  before: string,
  days: number,
): Promise<{ runs: SellerRunView[]; from: string; hasOlder: boolean }> {
  const supabase = await createSupabaseServerClient();
  const from = addDays(before, -days);
  const [page, older] = await Promise.all([
    supabase
      .from("delivery_runs")
      .select(RUN_WITH_ORDERS_COLUMNS)
      .eq("seller_id", sellerId)
      .gte("run_date", from)
      .lt("run_date", before)
      .order("delivery_start_at", { ascending: false })
      .limit(80),
    supabase
      .from("delivery_runs")
      .select("id, suborders!inner(id)")
      .eq("seller_id", sellerId)
      .lt("run_date", from)
      .limit(1),
  ]);
  if (page.error) throw page.error;
  if (older.error) throw older.error;
  return {
    runs: ((page.data ?? []) as unknown as Row[]).map(toRun),
    from,
    hasOlder: (older.data ?? []).length > 0,
  };
}

/** One run of a shop with its orders (RLS: that shop's members and admins). */
export async function getSellerRun(sellerId: string, runId: string): Promise<SellerRunView | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("delivery_runs")
    .select(RUN_COLUMNS)
    .eq("seller_id", sellerId)
    .eq("id", runId)
    .maybeSingle();
  if (error) throw error;
  return data ? toRun(data as Row) : null;
}
