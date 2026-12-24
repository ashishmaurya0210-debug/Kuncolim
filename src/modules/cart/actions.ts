"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type CartActionResult =
  | { status: "added" }
  | { status: "updated" }
  | { status: "restaurant_conflict"; currentRestaurant: string; newRestaurant: string }
  | { status: "signed_out" }
  | { status: "error"; message: string };

const addSchema = z.object({
  productId: z.uuid(),
  quantity: z.number().int().min(1).max(20),
  optionValueIds: z.array(z.uuid()).max(20),
  replaceRestaurant: z.boolean(),
});

function friendly(message: string | undefined): string {
  if (!message) return "Could not update your cart. Try again.";
  if (/only students/i.test(message)) return "Switch to your student workspace to shop.";
  if (/out of stock|no longer available|choose|invalid option|is closed/i.test(message))
    return message;
  return "Could not update your cart. Try again.";
}

export async function addToCartAction(input: {
  productId: string;
  quantity?: number;
  optionValueIds?: string[];
  replaceRestaurant?: boolean;
}): Promise<CartActionResult> {
  const parsed = addSchema.safeParse({
    productId: input.productId,
    quantity: input.quantity ?? 1,
    optionValueIds: input.optionValueIds ?? [],
    replaceRestaurant: input.replaceRestaurant ?? false,
  });
  if (!parsed.success) return { status: "error", message: "Invalid request." };

  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return { status: "signed_out" };

  const { data, error } = await supabase.rpc("cart_add", {
    p_product_id: parsed.data.productId,
    p_quantity: parsed.data.quantity,
    p_option_value_ids: parsed.data.optionValueIds,
    p_replace_restaurant: parsed.data.replaceRestaurant,
  });
  if (error) return { status: "error", message: friendly(error.message) };

  const result = data as { status: string; current_restaurant?: string; new_restaurant?: string };
  if (result.status === "restaurant_conflict") {
    return {
      status: "restaurant_conflict",
      currentRestaurant: result.current_restaurant ?? "another restaurant",
      newRestaurant: result.new_restaurant ?? "this restaurant",
    };
  }
  revalidatePath("/", "layout");
  return { status: "added" };
}

export async function setCartQuantityAction(
  itemId: string,
  quantity: number,
): Promise<CartActionResult> {
  if (
    !z.uuid().safeParse(itemId).success ||
    !Number.isInteger(quantity) ||
    quantity < 0 ||
    quantity > 20
  ) {
    return { status: "error", message: "Invalid request." };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("cart_set_quantity", {
    p_item_id: itemId,
    p_quantity: quantity,
  });
  if (error) return { status: "error", message: friendly(error.message) };
  revalidatePath("/", "layout");
  return { status: "updated" };
}

export async function toggleSavedAction(
  productId: string,
  save: boolean,
): Promise<CartActionResult> {
  if (!z.uuid().safeParse(productId).success)
    return { status: "error", message: "Invalid request." };
  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (typeof userId !== "string") return { status: "signed_out" };

  const { error } = save
    ? await supabase.from("saved_items").insert({ user_id: userId, product_id: productId })
    : await supabase.from("saved_items").delete().eq("user_id", userId).eq("product_id", productId);
  // 23505 = already saved (e.g. a double tap); treat as success.
  if (error && error.code !== "23505") {
    return { status: "error", message: "Could not update saved items." };
  }
  revalidatePath("/", "layout");
  return { status: "updated" };
}
