import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Row = Record<string, unknown>;
const one = (v: unknown) => (Array.isArray(v) ? v[0] : v) as Row | null;
const date = (v: unknown) => (v ? new Date(v as string) : null);

export type RequestKind = "cancel_order" | "cancel_run" | "cant_supply";

export type SellerRequestView = {
  id: string;
  kind: RequestKind;
  status: "pending" | "approved" | "rejected";
  reason: string;
  adminNote: string | null;
  requestedAt: Date;
  decidedAt: Date | null;
  sellerName: string;
  code: string | null;
  itemName: string | null;
  runStartAt: Date | null;
  runEndAt: Date | null;
  runId: string | null;
  suborderId: string | null;
};

const REQUEST_COLUMNS =
  "id, kind, status, reason, admin_note, requested_at, decided_at, run_id, suborder_id, sellers(name), delivery_runs(delivery_start_at, delivery_end_at), suborders(code, delivery_runs(delivery_start_at, delivery_end_at)), order_items(name)";

function toRequest(r: Row): SellerRequestView {
  const sub = one(r.suborders);
  const run = one(r.delivery_runs) ?? one(sub?.delivery_runs);
  return {
    id: r.id as string,
    kind: r.kind as RequestKind,
    status: r.status as SellerRequestView["status"],
    reason: r.reason as string,
    adminNote: (r.admin_note as string) ?? null,
    requestedAt: new Date(r.requested_at as string),
    decidedAt: date(r.decided_at),
    sellerName: (one(r.sellers)?.name as string) ?? "",
    code: (sub?.code as string) ?? null,
    itemName: (one(r.order_items)?.name as string) ?? null,
    runStartAt: date(run?.delivery_start_at),
    runEndAt: date(run?.delivery_end_at),
    runId: (r.run_id as string) ?? null,
    suborderId: (r.suborder_id as string) ?? null,
  };
}

/** The shop's own requests, newest first (RLS: shop members and admins). */
export async function getSellerRequests(sellerId: string): Promise<SellerRequestView[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("seller_requests")
    .select(REQUEST_COLUMNS)
    .eq("seller_id", sellerId)
    .order("requested_at", { ascending: false })
    .limit(30);
  if (error) throw error;
  return ((data ?? []) as Row[]).map(toRequest);
}

export type ExceptionRun = {
  id: string;
  sellerName: string;
  deliveryStartAt: Date;
  deliveryEndAt: Date;
  closedAt: Date | null;
  totalAtCutoffPaise: number;
  minimumPaise: number;
  mustGo: boolean;
  openOrders: number;
};

export type ExceptionOrder = {
  id: string;
  code: string;
  sellerName: string;
  dropPointName: string;
  deliveryStartAt: Date;
  deliveryEndAt: Date;
  codPaise: number;
  status: string;
  arrivedAt: Date | null;
  noShowReportedAt: Date | null;
  noShowNote: string | null;
};

export type LockedPin = {
  suborderId: string;
  code: string;
  failedAttempts: number;
  lockedAt: Date;
};

export type Exceptions = {
  undecidedRuns: ExceptionRun[];
  requests: SellerRequestView[];
  lockedPins: LockedPin[];
  noShowReports: ExceptionOrder[];
  uncollected: ExceptionOrder[];
};

const ORDER_COLUMNS =
  "id, code, status, cod_paise, drop_point_id, no_show_reported_at, no_show_note, sellers(name), drop_points(name), delivery_runs!inner(delivery_start_at, delivery_end_at, run_drop_points(drop_point_id, arrived_at))";

function toExceptionOrder(s: Row): ExceptionOrder {
  const run = one(s.delivery_runs)!;
  const arrival = ((run.run_drop_points as Row[]) ?? []).find(
    (p) => p.drop_point_id === s.drop_point_id,
  );
  return {
    id: s.id as string,
    code: s.code as string,
    sellerName: (one(s.sellers)?.name as string) ?? "",
    dropPointName: (one(s.drop_points)?.name as string) ?? "",
    deliveryStartAt: new Date(run.delivery_start_at as string),
    deliveryEndAt: new Date(run.delivery_end_at as string),
    codPaise: Number(s.cod_paise),
    status: s.status as string,
    arrivedAt: date(arrival?.arrived_at),
    noShowReportedAt: date(s.no_show_reported_at),
    noShowNote: (s.no_show_note as string) ?? null,
  };
}

/** Everything that needs an admin (R8.2 undecided runs, R8.6 locks, R8.8 no-shows, R8.9 requests). */
export async function getExceptions(marketId: string): Promise<Exceptions> {
  const supabase = await createSupabaseServerClient();
  const nowIso = new Date().toISOString();
  const [runs, requests, locked, reports, uncollected] = await Promise.all([
    supabase
      .from("delivery_runs")
      .select(
        "id, delivery_start_at, delivery_end_at, closed_at, total_at_cutoff_paise, min_value_paise, must_go, sellers(name), suborders(status)",
      )
      .eq("market_id", marketId)
      .eq("status", "awaiting_decision")
      .order("delivery_start_at"),
    supabase
      .from("seller_requests")
      .select(REQUEST_COLUMNS)
      .eq("market_id", marketId)
      .eq("status", "pending")
      .order("requested_at"),
    supabase.rpc("admin_locked_pins", { p_market_id: marketId }),
    supabase
      .from("suborders")
      .select(ORDER_COLUMNS)
      .eq("market_id", marketId)
      .not("no_show_reported_at", "is", null)
      .is("no_show_verdict", null)
      .in("status", ["approved", "ready"])
      .order("no_show_reported_at"),
    supabase
      .from("suborders")
      .select(ORDER_COLUMNS)
      .eq("market_id", marketId)
      .is("no_show_reported_at", null)
      .in("status", ["approved", "ready"])
      .lt("delivery_runs.delivery_end_at", nowIso)
      .limit(50),
  ]);
  for (const r of [runs, requests, locked, reports, uncollected]) if (r.error) throw r.error;

  return {
    undecidedRuns: ((runs.data ?? []) as Row[]).map((r) => ({
      id: r.id as string,
      sellerName: (one(r.sellers)?.name as string) ?? "",
      deliveryStartAt: new Date(r.delivery_start_at as string),
      deliveryEndAt: new Date(r.delivery_end_at as string),
      closedAt: date(r.closed_at),
      totalAtCutoffPaise: Number(r.total_at_cutoff_paise ?? 0),
      minimumPaise: Number(r.min_value_paise),
      mustGo: Boolean(r.must_go),
      openOrders: ((r.suborders as Row[]) ?? []).filter((s) =>
        ["confirmed", "approved", "ready"].includes(s.status as string),
      ).length,
    })),
    requests: ((requests.data ?? []) as Row[]).map(toRequest),
    lockedPins: ((locked.data ?? []) as Row[]).map((l) => ({
      suborderId: l.suborder_id as string,
      code: l.code as string,
      failedAttempts: Number(l.failed_attempts),
      lockedAt: new Date(l.updated_at as string),
    })),
    noShowReports: ((reports.data ?? []) as Row[]).map(toExceptionOrder),
    uncollected: ((uncollected.data ?? []) as Row[]).map(toExceptionOrder),
  };
}

export type StudentRecord = {
  studentId: string;
  email: string;
  fullName: string | null;
  suborders: number;
  collectedOriginal: number;
  collectedAfterReschedule: number;
  reschedules: number;
  cancelFree: number;
  cancelLate: number;
  cancelAfterOrderBy: number;
  cancelNoReschedule: number;
  cancelAfterReschedule: number;
  noFault: number;
  noShows: number;
  lastOrderAt: Date | null;
};

/** Behaviour record, counts only (R12.1–R12.3). Admins only; test accounts excluded. */
export async function getStudentRecords(
  marketId: string,
  days: number | null,
): Promise<StudentRecord[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_student_behaviour", {
    p_market_id: marketId,
    p_days: days,
  });
  if (error) throw error;
  return ((data ?? []) as Row[]).map((r) => ({
    studentId: r.student_id as string,
    email: r.email as string,
    fullName: (r.full_name as string) ?? null,
    suborders: Number(r.suborders),
    collectedOriginal: Number(r.collected_original),
    collectedAfterReschedule: Number(r.collected_after_reschedule),
    reschedules: Number(r.reschedules),
    cancelFree: Number(r.cancel_free),
    cancelLate: Number(r.cancel_late),
    cancelAfterOrderBy: Number(r.cancel_after_order_by),
    cancelNoReschedule: Number(r.cancel_no_reschedule),
    cancelAfterReschedule: Number(r.cancel_after_reschedule),
    noFault: Number(r.no_fault),
    noShows: Number(r.no_shows),
    lastOrderAt: date(r.last_order_at),
  }));
}

export type PilotMetrics = {
  orders: Record<string, number>;
  runs: Record<string, number>;
  sellerRequests: Record<string, number>;
  pinsLocked: number;
  generatedAt: Date;
};

export async function getPilotMetrics(marketId: string): Promise<PilotMetrics> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_pilot_metrics", { p_market_id: marketId });
  if (error) throw error;
  const d = (data ?? {}) as Row;
  const nums = (v: unknown) =>
    Object.fromEntries(Object.entries((v ?? {}) as Row).map(([k, x]) => [k, Number(x ?? 0)]));
  return {
    orders: nums(d.orders),
    runs: nums(d.runs),
    sellerRequests: nums(d.seller_requests),
    pinsLocked: Number(d.pins_locked ?? 0),
    generatedAt: new Date(String(d.generated_at ?? new Date().toISOString())),
  };
}
