"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentMarket } from "@/modules/markets/queries";
import {
  type Decision,
  MARKET_SETTING_FIELDS,
  type PickupStatus,
  wholeNumberInRange,
} from "./logic";

type Fail = { ok: false; message: string };

/** Database messages raised on purpose (P0001/22023/P0002) are written for people; others aren't. */
function friendly(e: { message?: string; code?: string } | null, fallback: string): string {
  if (!e) return fallback;
  if (e.code === "42501") return "You don’t have access to do that.";
  if (
    (e.code === "P0001" || e.code === "22023" || e.code === "P0002") &&
    e.message &&
    e.message.length < 220
  ) {
    return e.message;
  }
  return fallback;
}

function refresh() {
  revalidatePath("/seller", "layout");
  revalidatePath("/admin", "layout");
  revalidatePath("/orders", "layout");
}

const uuid = z.uuid();
const decisionSchema = z.enum(["pack", "deliver_anyway", "move"]);

export type DecisionPreview = {
  available: boolean;
  blocked: number;
  moving: number;
  cancelling: number;
  orders: number;
  targets: { deliveryStartAt: string; deliveryEndAt: string }[];
};

export type DecideResult =
  | { ok: true; preview: DecisionPreview }
  | { ok: true; decided: { moved: number; cancelled: number; approved: number } }
  | Fail;

/** Run decision by the shop, or by an admin with a reason (R8.2–R8.3). Preview first for Move. */
export async function decideRunAction(input: {
  runId: string;
  decision: Decision;
  note?: string;
  preview?: boolean;
}): Promise<DecideResult> {
  if (!uuid.safeParse(input.runId).success || !decisionSchema.safeParse(input.decision).success) {
    return { ok: false, message: "Choose a decision." };
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("decide_run", {
    p_run_id: input.runId,
    p_decision: input.decision,
    p_note: input.note?.trim() || null,
    p_dry_run: Boolean(input.preview),
  });
  if (error)
    return { ok: false, message: friendly(error, "Could not record the decision. Try again.") };
  const r = data as Record<string, unknown>;
  if (input.preview) {
    return {
      ok: true,
      preview: {
        available: r.available !== false,
        blocked: Number(r.blocked ?? 0),
        moving: Number(r.moving ?? 0),
        cancelling: Number(r.cancelling ?? 0),
        orders: Number(r.orders ?? 0),
        targets: ((r.targets as Record<string, string>[]) ?? []).map((t) => ({
          deliveryStartAt: t.delivery_start_at!,
          deliveryEndAt: t.delivery_end_at!,
        })),
      },
    };
  }
  refresh();
  return {
    ok: true,
    decided: {
      moved: Number(r.moved ?? 0),
      cancelled: Number(r.cancelled ?? 0),
      approved: Number(r.approved ?? 0),
    },
  };
}

export async function markArrivedAction(input: {
  runId: string;
  dropPointId: string;
}): Promise<{ ok: true } | Fail> {
  if (!uuid.safeParse(input.runId).success || !uuid.safeParse(input.dropPointId).success) {
    return { ok: false, message: "Choose a pickup point." };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("seller_mark_arrived", {
    p_run_id: input.runId,
    p_drop_point_id: input.dropPointId,
  });
  if (error) return { ok: false, message: friendly(error, "Could not mark arrival. Try again.") };
  refresh();
  return { ok: true };
}

export type PickupResult = {
  status: PickupStatus;
  code?: string;
  codDuePaise?: number;
  attemptsLeft?: number;
  dropPoint?: string | null;
  deliveryStartAt?: string;
  items?: { name: string; packSize: string | null; quantity: number; options: string[] }[];
};

const pickupSchema = z.object({
  code: z.string().trim().min(3).max(20),
  pin: z.string().trim().max(8),
  codPaise: z.number().int().min(0).optional(),
});

/** Check (complete=false) or hand over (complete=true) with code + PIN (R8.6). PIN never stored. */
export async function pickupAction(input: {
  code: string;
  pin: string;
  codPaise?: number;
  complete: boolean;
}): Promise<PickupResult | Fail> {
  const parsed = pickupSchema.safeParse(input);
  if (!parsed.success) return { status: "not_found" };
  const supabase = await createSupabaseServerClient();
  const { data, error } = input.complete
    ? await supabase.rpc("complete_pickup", {
        p_code: parsed.data.code,
        p_pin: parsed.data.pin,
        p_cod_paise: parsed.data.codPaise ?? -1,
      })
    : await supabase.rpc("check_pickup", { p_code: parsed.data.code, p_pin: parsed.data.pin });
  if (error)
    return { ok: false, message: friendly(error, "Could not check the order. Try again.") };
  const r = data as Record<string, unknown>;
  if (r.status === "collected") refresh();
  return {
    status: r.status as PickupStatus,
    code: (r.code as string) ?? undefined,
    codDuePaise: r.cod_due_paise == null ? undefined : Number(r.cod_due_paise),
    attemptsLeft: r.attempts_left == null ? undefined : Number(r.attempts_left),
    dropPoint: (r.drop_point as string) ?? null,
    deliveryStartAt: (r.delivery_start_at as string) ?? undefined,
    items: ((r.items as Record<string, unknown>[]) ?? []).map((i) => ({
      name: String(i.name),
      packSize: (i.pack_size as string) ?? null,
      quantity: Number(i.quantity),
      options: ((i.options as { name?: string }[]) ?? []).map((o) => o.name ?? "").filter(Boolean),
    })),
  };
}

export async function reportNoShowAction(input: {
  suborderId: string;
  note: string;
}): Promise<{ ok: true } | Fail> {
  if (!uuid.safeParse(input.suborderId).success) return { ok: false, message: "Order not found." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("report_no_show", {
    p_suborder_id: input.suborderId,
    p_note: input.note.trim().slice(0, 300) || null,
  });
  if (error) return { ok: false, message: friendly(error, "Could not report. Try again.") };
  refresh();
  return { ok: true };
}

export async function sellerRequestAction(input: {
  kind: "cancel_order" | "cancel_run" | "cant_supply";
  targetId: string;
  reason: string;
}): Promise<{ ok: true; already: boolean } | Fail> {
  const parsed = z
    .object({
      kind: z.enum(["cancel_order", "cancel_run", "cant_supply"]),
      targetId: z.uuid(),
      reason: z.string().trim().min(3, { error: "Give a short reason." }).max(300),
    })
    .safeParse(input);
  if (!parsed.success)
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Give a reason." };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("seller_request", {
    p_kind: parsed.data.kind,
    p_target_id: parsed.data.targetId,
    p_reason: parsed.data.reason,
  });
  if (error)
    return { ok: false, message: friendly(error, "Could not send the request. Try again.") };
  refresh();
  return { ok: true, already: (data as { status?: string })?.status === "already_requested" };
}

// ── Admin ──

const noteSchema = z
  .string()
  .trim()
  .min(5, { error: "Add a short note (at least 5 characters)." })
  .max(300);

export async function decideRequestAction(input: {
  requestId: string;
  approve: boolean;
  note: string;
}): Promise<{ ok: true } | Fail> {
  const note = noteSchema.safeParse(input.note);
  if (!uuid.safeParse(input.requestId).success) return { ok: false, message: "Request not found." };
  if (!note.success) return { ok: false, message: note.error.issues[0]!.message };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_decide_request", {
    p_request_id: input.requestId,
    p_approve: input.approve,
    p_note: note.data,
  });
  if (error) return { ok: false, message: friendly(error, "Could not save. Try again.") };
  refresh();
  return { ok: true };
}

export async function resetPinAction(input: {
  suborderId: string;
  reason: string;
}): Promise<{ ok: true } | Fail> {
  const note = noteSchema.safeParse(input.reason);
  if (!uuid.safeParse(input.suborderId).success) return { ok: false, message: "Order not found." };
  if (!note.success) return { ok: false, message: note.error.issues[0]!.message };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_reset_pickup_pin", {
    p_suborder_id: input.suborderId,
    p_reason: note.data,
  });
  if (error) return { ok: false, message: friendly(error, "Could not reset. Try again.") };
  refresh();
  return { ok: true };
}

export async function resolveNoShowAction(input: {
  suborderId: string;
  verdict: "confirmed" | "rejected";
  note: string;
  sellerFailure: boolean;
}): Promise<{ ok: true } | Fail> {
  const note = noteSchema.safeParse(input.note);
  if (!uuid.safeParse(input.suborderId).success) return { ok: false, message: "Order not found." };
  if (!note.success) return { ok: false, message: note.error.issues[0]!.message };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_resolve_no_show", {
    p_suborder_id: input.suborderId,
    p_verdict: input.verdict === "confirmed" ? "confirmed" : "rejected",
    p_note: note.data,
    p_seller_failure: input.sellerFailure,
  });
  if (error) return { ok: false, message: friendly(error, "Could not save. Try again.") };
  refresh();
  return { ok: true };
}

export async function adminCancelAction(input: {
  suborderId: string;
  reason: string;
  sellerFailure: boolean;
}): Promise<{ ok: true } | Fail> {
  const note = noteSchema.safeParse(input.reason);
  if (!uuid.safeParse(input.suborderId).success) return { ok: false, message: "Order not found." };
  if (!note.success) return { ok: false, message: note.error.issues[0]!.message };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_cancel_suborder", {
    p_suborder_id: input.suborderId,
    p_reason: note.data,
    p_seller_failure: input.sellerFailure,
  });
  if (error) return { ok: false, message: friendly(error, "Could not cancel. Try again.") };
  refresh();
  return { ok: true };
}

/** Admin-editable market settings (validated here and again in the database). */
export async function saveMarketSettingsAction(
  values: Record<string, string>,
): Promise<{ ok: true } | (Fail & { field?: string })> {
  const settings: Record<string, number> = {};
  for (const f of MARKET_SETTING_FIELDS) {
    const n = wholeNumberInRange(values[f.key] ?? "", f.min, f.max);
    if (n === null) {
      return {
        ok: false,
        field: f.key,
        message: `${f.label}: enter a whole number from ${f.min} to ${f.max}.`,
      };
    }
    settings[f.key] = n;
  }
  const market = await getCurrentMarket();
  if (!market) return { ok: false, message: "No market." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_save_market_settings", {
    p_market_id: market.id,
    p_settings: settings,
  });
  if (error)
    return { ok: false, message: friendly(error, "Could not save the settings. Try again.") };
  refresh();
  return { ok: true };
}
