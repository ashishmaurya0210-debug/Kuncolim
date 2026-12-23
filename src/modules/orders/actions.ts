"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { CancelKind } from "@/modules/fulfilment/logic";
import { friendlyOrderError } from "./logic";

export type PlaceOrderResult =
  { status: "error"; message: string } | { status: "price_changed"; netPaise: number };

const placeSchema = z.object({
  checkoutRequestId: z.uuid(),
  expectedNetPaise: z.number().int().min(0),
  sections: z
    .array(
      z.object({
        sellerId: z.uuid(),
        runId: z.uuid(),
        dropPointId: z.uuid(),
        fallback: z.enum(["move", "cancel"]),
      }),
    )
    .min(1)
    .max(10),
});

/** Places the Mart part of the cart. Redirects to the order page on success. */
export async function placeOrderAction(input: unknown): Promise<PlaceOrderResult> {
  const parsed = placeSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "error", message: "Choose a slot, pickup point and fallback for every shop." };
  }
  const { checkoutRequestId, expectedNetPaise, sections } = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("place_order", {
    p_checkout_request_id: checkoutRequestId,
    p_expected_net_paise: expectedNetPaise,
    p_sections: sections.map((s) => ({
      seller_id: s.sellerId,
      run_id: s.runId,
      drop_point_id: s.dropPointId,
      fallback: s.fallback,
    })),
  });
  if (error) return { status: "error", message: friendlyOrderError(error.message, error.code) };

  const result = data as { status: string; order_id?: string; net_paise?: number };
  if (result.status === "price_changed") {
    revalidatePath("/checkout");
    return { status: "price_changed", netPaise: Number(result.net_paise ?? 0) };
  }
  if (result.status !== "placed" || !result.order_id) {
    return { status: "error", message: friendlyOrderError(undefined, undefined) };
  }
  revalidatePath("/", "layout");
  redirect(`/orders/${result.order_id}?placed=1`);
}

export type CancelResult =
  | { status: "cancelled" }
  | { status: "confirm"; kind: CancelKind }
  | { status: "error"; message: string };

const cancelSchema = z.object({
  suborderId: z.uuid(),
  mode: z.enum(["ordinary", "cant_collect"]),
  expectedKind: z.enum([
    "free",
    "late",
    "after_order_by",
    "no_reschedule",
    "after_reschedule",
    "no_fault",
  ]),
});

/**
 * Cancels one shop's part (R9.2–R9.5). The server classifies the cancellation; if its answer
 * differs from the warning the student confirmed, nothing happens and the new kind comes back
 * so the student can read the new warning and confirm again.
 */
export async function cancelSuborderAction(input: {
  suborderId: string;
  mode: "ordinary" | "cant_collect";
  expectedKind: CancelKind;
}): Promise<CancelResult> {
  const parsed = cancelSchema.safeParse(input);
  if (!parsed.success) return { status: "error", message: "Order not found" };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("student_cancel_suborder", {
    p_suborder_id: parsed.data.suborderId,
    p_mode: parsed.data.mode,
    p_expected_kind: parsed.data.expectedKind,
  });
  if (error) {
    return {
      status: "error",
      message:
        error.code === "P0002" ? "Order not found" : friendlyOrderError(error.message, error.code),
    };
  }
  const r = data as { status: string; kind?: CancelKind };
  revalidatePath("/orders", "layout");
  if (r.status === "confirm" && r.kind) return { status: "confirm", kind: r.kind };
  return { status: "cancelled" };
}

export type RescheduleResult =
  { status: "rescheduled" } | { status: "changed" } | { status: "error"; message: string };

/** Moves one shop's part to the next eligible delivery, once (R9.4). */
export async function rescheduleAction(input: {
  suborderId: string;
  runId: string;
}): Promise<RescheduleResult> {
  const parsed = z.object({ suborderId: z.uuid(), runId: z.uuid() }).safeParse(input);
  if (!parsed.success) return { status: "error", message: "Order not found" };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("reschedule_suborder", {
    p_suborder_id: parsed.data.suborderId,
    p_expected_run_id: parsed.data.runId,
  });
  if (error) {
    return {
      status: "error",
      message:
        error.code === "P0002" ? "Order not found" : friendlyOrderError(error.message, error.code),
    };
  }
  revalidatePath("/orders", "layout");
  return (data as { status: string }).status === "changed"
    ? { status: "changed" }
    : { status: "rescheduled" };
}

/** The pickup PIN for the signed-in student's own active suborder; never logged. */
export async function revealPinAction(suborderId: string): Promise<{ pin: string | null }> {
  if (!z.uuid().safeParse(suborderId).success) return { pin: null };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_my_pin", { p_suborder_id: suborderId });
  if (error || typeof data !== "string") return { pin: null };
  return { pin: data };
}
