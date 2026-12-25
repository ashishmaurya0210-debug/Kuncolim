import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { type CancelKind, parseOptions, type SuborderOptions } from "@/modules/fulfilment/logic";

type Row = Record<string, unknown>;
const one = (v: unknown) => (Array.isArray(v) ? v[0] : v) as Row | null;

export type SuborderStatus =
  "confirmed" | "approved" | "ready" | "collected" | "cancelled" | "no_show";

export type OrderItemView = {
  id: string;
  name: string;
  packSize: string | null;
  options: string[];
  quantity: number;
  unitPricePaise: number;
  lineTotalPaise: number;
};

export type SuborderView = {
  id: string;
  code: string;
  status: SuborderStatus;
  fallback: "move" | "cancel";
  seller: { id: string; name: string; illustration: string | null };
  dropPointId: string | null;
  dropPointName: string;
  cutoffAt: Date;
  deliveryStartAt: Date;
  deliveryEndAt: Date;
  grossPaise: number;
  discountPaise: number;
  netPaise: number;
  advancePaise: number;
  codPaise: number;
  cancelledAt: Date | null;
  /** Student-facing only: never rendered on seller screens (R12.2). */
  cancelKind: CancelKind | null;
  cancelReason: string | null;
  freeCancelUntil: Date | null;
  runId: string;
  runStatus: string;
  /** The student rescheduled this order (once only). */
  rescheduled: boolean;
  /** The shop moved this order into its current run (Move decision). */
  movedByShopIntoThisRun: boolean;
  carriedOver: "moved" | "rescheduled" | null;
  changedByShop: boolean;
  readyAt: Date | null;
  collectedAt: Date | null;
  noShowReportedAt: Date | null;
  noShowVerdict: "confirmed" | "rejected" | null;
  /** When the student placed the order. */
  placedAt: Date;
  /** When it joined its current delivery: placed, or later moved by the shop / rescheduled. */
  arrivedAt: Date;
  items: OrderItemView[];
  removedItems: string[];
};

export type OrderView = {
  id: string;
  orderNumber: number;
  status: string;
  createdAt: Date;
  netPaise: number;
  codPaise: number;
  suborders: SuborderView[];
};

export const SUBORDER_COLUMNS =
  "id, code, status, created_at, fallback, drop_point_id, gross_paise, discount_paise, net_paise, advance_paise, cod_paise, cancelled_at, cancel_kind, cancel_reason, free_cancel_until, run_id, rescheduled_at, seller_moved_at, seller_moved_into_run_id, changed_by_shop_at, ready_at, collected_at, no_show_reported_at, no_show_verdict, sellers(id, name, illustration), drop_points(name), delivery_runs(status, cutoff_at, delivery_start_at, delivery_end_at), order_items(id, name, pack_size, options, quantity, unit_price_paise, line_total_paise, status)";

const date = (v: unknown) => (v ? new Date(v as string) : null);

/** Placed, rescheduled into this delivery or moved into it by the shop — whichever is latest. */
function arrivedInRun(s: Row): Date {
  const times = [s.created_at, s.rescheduled_at, s.seller_moved_at]
    .filter(Boolean)
    .map((v) => new Date(v as string).getTime());
  return new Date(Math.max(...times));
}

export function toSuborder(s: Row): SuborderView {
  const seller = one(s.sellers)!;
  const run = one(s.delivery_runs)!;
  return {
    id: s.id as string,
    code: s.code as string,
    status: s.status as SuborderStatus,
    fallback: s.fallback as "move" | "cancel",
    seller: {
      id: seller.id as string,
      name: seller.name as string,
      illustration: (seller.illustration as string) ?? null,
    },
    dropPointId: (s.drop_point_id as string) ?? null,
    dropPointName: (one(s.drop_points)?.name as string) ?? "",
    cutoffAt: new Date(run.cutoff_at as string),
    deliveryStartAt: new Date(run.delivery_start_at as string),
    deliveryEndAt: new Date(run.delivery_end_at as string),
    grossPaise: Number(s.gross_paise),
    discountPaise: Number(s.discount_paise),
    netPaise: Number(s.net_paise),
    advancePaise: Number(s.advance_paise),
    codPaise: Number(s.cod_paise),
    cancelledAt: date(s.cancelled_at),
    cancelKind: (s.cancel_kind as CancelKind) ?? null,
    cancelReason: (s.cancel_reason as string) ?? null,
    freeCancelUntil: date(s.free_cancel_until),
    runId: s.run_id as string,
    runStatus: (run.status as string) ?? "open",
    rescheduled: Boolean(s.rescheduled_at),
    movedByShopIntoThisRun: Boolean(
      s.seller_moved_into_run_id && s.seller_moved_into_run_id === s.run_id,
    ),
    // The latest change wins: a student reschedule after a shop move (or the reverse).
    carriedOver:
      s.rescheduled_at &&
      (!s.seller_moved_at || String(s.rescheduled_at) > String(s.seller_moved_at))
        ? "rescheduled"
        : s.seller_moved_at
          ? "moved"
          : null,
    changedByShop: Boolean(s.changed_by_shop_at),
    readyAt: date(s.ready_at),
    collectedAt: date(s.collected_at),
    noShowReportedAt: date(s.no_show_reported_at),
    noShowVerdict: (s.no_show_verdict as "confirmed" | "rejected") ?? null,
    placedAt: new Date(s.created_at as string),
    arrivedAt: arrivedInRun(s),
    removedItems: ((s.order_items as Row[]) ?? [])
      .filter((i) => i.status === "removed")
      .map((i) => i.name as string),
    items: ((s.order_items as Row[]) ?? [])
      .filter((i) => i.status === "active")
      .map((i) => ({
        id: i.id as string,
        name: i.name as string,
        packSize: (i.pack_size as string) ?? null,
        options: ((i.options as { name?: string }[]) ?? [])
          .map((o) => o.name ?? "")
          .filter(Boolean),
        quantity: Number(i.quantity),
        unitPricePaise: Number(i.unit_price_paise),
        lineTotalPaise: Number(i.line_total_paise),
      })),
  };
}

function toOrder(o: Row): OrderView {
  return {
    id: o.id as string,
    orderNumber: Number(o.order_number),
    status: o.status as string,
    createdAt: new Date(o.created_at as string),
    netPaise: Number(o.net_paise),
    codPaise: Number(o.cod_paise),
    suborders: ((o.suborders as Row[]) ?? [])
      .map(toSuborder)
      .sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true })),
  };
}

/** The signed-in student's orders, newest first. RLS limits rows to their own. */
export async function getMyOrders(studentId: string, limit = 30): Promise<OrderView[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("orders")
    .select(
      `id, order_number, status, created_at, net_paise, cod_paise, suborders(${SUBORDER_COLUMNS})`,
    )
    .eq("student_id", studentId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return ((data ?? []) as Row[]).map(toOrder);
}

export async function getMyOrder(studentId: string, orderId: string): Promise<OrderView | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("orders")
    .select(
      `id, order_number, status, created_at, net_paise, cod_paise, suborders(${SUBORDER_COLUMNS})`,
    )
    .eq("student_id", studentId)
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw error;
  return data ? toOrder(data as Row) : null;
}

/** What the student may do with each part of one order now, keyed by suborder id (R9). */
export async function getMyOrderOptions(orderId: string): Promise<Record<string, SuborderOptions>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_my_order_options", { p_order_id: orderId });
  if (error) throw error;
  const out: Record<string, SuborderOptions> = {};
  for (const [id, raw] of Object.entries((data ?? {}) as Record<string, unknown>)) {
    const parsed = parseOptions(raw);
    if (parsed) out[id] = parsed;
  }
  return out;
}

/** Closes runs whose order-by time has passed (the server job also runs every minute). */
export async function closeDueRuns(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.rpc("close_due_runs_now");
}
