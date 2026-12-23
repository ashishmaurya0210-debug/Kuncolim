"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getViewer, hasRole } from "@/modules/auth/session";
import { scheduleInputSchema, type ScheduleInput } from "./schemas";

export type ScheduleResult =
  | { status: "saved"; runsUpdated: number; runsKept: number }
  | { status: "confirm"; runsUpdated: number; runsKept: number }
  | { status: "error"; message: string; field?: string };

function friendly(message: string | undefined, code: string | undefined): string {
  if (code === "42501") return "You can't change this shop's schedule.";
  if ((code === "22023" || code === "P0001" || code === "P0002") && message) return message;
  return "Could not save the schedule. Try again.";
}

/**
 * Seller (own shop) or admin (any shop). With confirm=false, an edit that touches upcoming
 * runs is only previewed: the caller shows what will change and asks again with confirm=true.
 */
export async function saveScheduleAction(input: ScheduleInput): Promise<ScheduleResult> {
  const parsed = scheduleInputSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      status: "error",
      message: issue?.message ?? "Check the form.",
      field: String(issue?.path[0] ?? ""),
    };
  }
  const v = parsed.data;
  const supabase = await createSupabaseServerClient();
  const args = {
    p_schedule_id: v.scheduleId,
    p_seller_id: v.sellerId,
    p_days: v.days,
    p_cutoff: v.cutoff,
    p_start: v.start,
    p_end: v.end,
    p_min_paise: v.minimum,
    p_drop_point_ids: v.dropPointIds,
    p_active: v.active,
  };

  if (v.scheduleId && !v.confirm) {
    const { data, error } = await supabase.rpc("save_run_schedule", { ...args, p_dry_run: true });
    if (error) return { status: "error", message: friendly(error.message, error.code) };
    const p = data as { runs_updated: number; runs_kept: number };
    if (p.runs_updated > 0 || p.runs_kept > 0) {
      return { status: "confirm", runsUpdated: p.runs_updated, runsKept: p.runs_kept };
    }
  }

  const { data, error } = await supabase.rpc("save_run_schedule", { ...args, p_dry_run: false });
  if (error) return { status: "error", message: friendly(error.message, error.code) };
  const r = data as { runs_updated: number; runs_kept: number };
  revalidatePath("/seller", "layout");
  revalidatePath("/admin/schedules");
  revalidatePath("/mart", "layout");
  revalidatePath("/food", "layout");
  return { status: "saved", runsUpdated: r.runs_updated, runsKept: r.runs_kept };
}

async function requireAdmin() {
  const viewer = await getViewer();
  if (!viewer || !hasRole(viewer, "admin") || !viewer.marketId) return null;
  return viewer as typeof viewer & { marketId: string };
}

export type SimpleResult = { ok: true } | { ok: false; message: string };

const dropPointSchema = z.object({
  id: z.uuid().nullable(),
  name: z.string().trim().min(2, { error: "Name must be 2–60 characters." }).max(60),
  active: z.boolean(),
});

export async function saveDropPointAction(input: {
  id: string | null;
  name: string;
  active: boolean;
}): Promise<SimpleResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, message: "Only admins can change pickup points." };
  const parsed = dropPointSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the name." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_save_drop_point", {
    p_market_id: admin.marketId,
    p_id: parsed.data.id,
    p_name: parsed.data.name,
    p_active: parsed.data.active,
    p_sort_order: null,
  });
  if (error) return { ok: false, message: friendly(error.message, error.code) };
  revalidatePath("/", "layout");
  return { ok: true };
}

const settingsSchema = z.object({
  bookingDays: z.coerce.number().int().min(0).max(14),
  minCutoffGapMinutes: z.coerce.number().int().min(0).max(480),
});

export async function saveDeliverySettingsAction(input: {
  bookingDays: string;
  minCutoffGapMinutes: string;
}): Promise<SimpleResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, message: "Only admins can change delivery settings." };
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Booking window must be 0–14 days and the gap 0–480 minutes." };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_set_delivery_settings", {
    p_market_id: admin.marketId,
    p_booking_days: parsed.data.bookingDays,
    p_min_cutoff_gap_minutes: parsed.data.minCutoffGapMinutes,
  });
  if (error) return { ok: false, message: friendly(error.message, error.code) };
  revalidatePath("/", "layout");
  return { ok: true };
}
