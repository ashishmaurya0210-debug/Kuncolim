"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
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

export type CancelResult = { status: "cancelled" } | { status: "error"; message: string };

export async function cancelSuborderAction(suborderId: string): Promise<CancelResult> {
  if (!z.uuid().safeParse(suborderId).success) {
    return { status: "error", message: "Order not found" };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("cancel_suborder", {
    p_suborder_id: suborderId,
    p_reason: "Cancelled by student",
  });
  if (error) {
    return {
      status: "error",
      message:
        error.code === "P0002" ? "Order not found" : friendlyOrderError(error.message, error.code),
    };
  }
  revalidatePath("/orders", "layout");
  return { status: "cancelled" };
}

/** The pickup PIN for the signed-in student's own active suborder; never logged. */
export async function revealPinAction(suborderId: string): Promise<{ pin: string | null }> {
  if (!z.uuid().safeParse(suborderId).success) return { pin: null };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_my_pin", { p_suborder_id: suborderId });
  if (error || typeof data !== "string") return { pin: null };
  return { pin: data };
}
