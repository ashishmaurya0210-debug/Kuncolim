import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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
  items: OrderItemView[];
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

const SUBORDER_COLUMNS =
  "id, code, status, fallback, gross_paise, discount_paise, net_paise, advance_paise, cod_paise, cancelled_at, sellers(id, name, illustration), drop_points(name), delivery_runs(cutoff_at, delivery_start_at, delivery_end_at), order_items(id, name, pack_size, options, quantity, unit_price_paise, line_total_paise, status)";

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
    dropPointName: (one(s.drop_points)?.name as string) ?? "",
    cutoffAt: new Date(run.cutoff_at as string),
    deliveryStartAt: new Date(run.delivery_start_at as string),
    deliveryEndAt: new Date(run.delivery_end_at as string),
    grossPaise: Number(s.gross_paise),
    discountPaise: Number(s.discount_paise),
    netPaise: Number(s.net_paise),
    advancePaise: Number(s.advance_paise),
    codPaise: Number(s.cod_paise),
    cancelledAt: s.cancelled_at ? new Date(s.cancelled_at as string) : null,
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
