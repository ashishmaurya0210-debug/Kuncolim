"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fieldErrors } from "@/modules/auth/schemas";
import type { FormState } from "@/modules/auth/types";
import { getMySeller } from "./queries";
import { productFormSchema, slugify } from "./schemas";

async function currentSeller() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (typeof userId !== "string") return { supabase, seller: null };
  return { supabase, seller: await getMySeller(userId) };
}

export type AvailabilityPreview = {
  affected: { code: string; quantity: number; valuePaise: number; empty: boolean }[];
  cancelCount: number;
  protectedCount: number;
};

/**
 * One-tap In stock / Out of stock (brief §10, R7.4). Switching off first previews the open
 * orders that include the item: if there are none it applies at once, otherwise it returns
 * the preview and the seller confirms (confirm = true). Approved orders keep the item.
 */
export async function setAvailabilityAction(
  productId: string,
  available: boolean,
  confirm = false,
): Promise<{ ok: true } | { ok: false; message?: string; preview?: AvailabilityPreview }> {
  if (!z.uuid().safeParse(productId).success) return { ok: false, message: "Invalid item." };
  const supabase = await createSupabaseServerClient();
  if (!available && !confirm) {
    const { data, error } = await supabase.rpc("set_product_availability", {
      p_product_id: productId,
      p_available: false,
      p_dry_run: true,
    });
    if (error) return { ok: false, message: "Could not update. Try again." };
    const p = data as {
      affected: { code: string; quantity: number; value_paise: number; empty: boolean }[];
      cancel_count: number;
      protected_count: number;
    };
    if (p.affected.length > 0 || p.protected_count > 0) {
      return {
        ok: false,
        preview: {
          affected: p.affected.map((a) => ({
            code: a.code,
            quantity: Number(a.quantity),
            valuePaise: Number(a.value_paise),
            empty: Boolean(a.empty),
          })),
          cancelCount: Number(p.cancel_count),
          protectedCount: Number(p.protected_count),
        },
      };
    }
  }
  const { error } = await supabase.rpc("set_product_availability", {
    p_product_id: productId,
    p_available: available,
    p_dry_run: false,
  });
  if (error)
    return {
      ok: false,
      message: error.code === "42501" ? "Not your item." : "Could not update. Try again.",
    };
  revalidatePath("/seller", "layout");
  revalidatePath("/mart", "layout");
  revalidatePath("/food", "layout");
  revalidatePath("/orders", "layout");
  return { ok: true };
}

/** Counted stock. Cannot go below what is already promised (reserved + approved). */
export async function setOnHandAction(
  productId: string,
  onHand: number,
): Promise<{ ok: boolean; message?: string }> {
  if (
    !z.uuid().safeParse(productId).success ||
    !Number.isInteger(onHand) ||
    onHand < 0 ||
    onHand > 100_000
  ) {
    return { ok: false, message: "Enter a whole number." };
  }
  const { supabase, seller } = await currentSeller();
  if (!seller) return { ok: false, message: "Sign in as a seller." };
  const { data, error } = await supabase
    .from("inventory")
    .update({ on_hand: onHand })
    .eq("product_id", productId)
    .select("product_id");
  if (error) {
    return {
      ok: false,
      message:
        error.code === "23514"
          ? "That is less than what students have already ordered."
          : "Could not update. Try again.",
    };
  }
  if (!data?.length) return { ok: false, message: "Could not update. Try again." };
  revalidatePath("/seller/inventory");
  return { ok: true };
}

function bool(formData: FormData, key: string) {
  return formData.get(key) === "on" || formData.get(key) === "true";
}
function str(formData: FormData, key: string) {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
}

export async function saveProductAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const productId = str(formData, "productId") || null;
  const values = Object.fromEntries(
    [
      "name",
      "description",
      "packSize",
      "price",
      "barcode",
      "categoryId",
      "newCategory",
      "diet",
      "illustration",
      "imageUrl",
      "stockMode",
      "onHand",
    ].map((k) => [k, str(formData, k)]),
  );
  const parsed = productFormSchema.safeParse({
    ...values,
    isPopular: bool(formData, "isPopular"),
    active: bool(formData, "active"),
    perishable: bool(formData, "perishable"),
    isAvailable: bool(formData, "isAvailable"),
    tagIds: formData.getAll("tagIds").filter((v): v is string => typeof v === "string"),
  });
  if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error), values };

  const { supabase, seller } = await currentSeller();
  if (!seller) return { status: "error", message: "Sign in as a seller.", values };
  const input = parsed.data;

  // New category typed by the seller.
  let categoryId = input.categoryId;
  if (input.newCategory) {
    const slug = slugify(input.newCategory);
    const { data: existing } = await supabase
      .from("categories")
      .select("id")
      .eq("seller_id", seller.id)
      .eq("slug", slug)
      .maybeSingle();
    if (existing) {
      categoryId = existing.id;
    } else {
      const { data: created, error } = await supabase
        .from("categories")
        .insert({
          market_id: seller.marketId,
          seller_id: seller.id,
          name: input.newCategory,
          slug,
          sort_order: 99,
        })
        .select("id")
        .single();
      if (error) return { status: "error", message: "Could not create the category.", values };
      categoryId = created.id;
    }
  }

  const row = {
    category_id: categoryId,
    name: input.name,
    description: input.description,
    pack_size: input.packSize,
    price_paise: input.price,
    barcode: input.barcode,
    diet: seller.kind === "restaurant" ? input.diet : null,
    illustration: input.illustration,
    image_url: input.imageUrl,
    is_popular: input.isPopular,
    active: input.active,
    perishable: seller.kind === "mart" ? input.perishable : false,
  };

  let id = productId;
  if (id) {
    const { data, error } = await supabase
      .from("products")
      .update(row)
      .eq("id", id)
      .eq("seller_id", seller.id)
      .select("id");
    if (error || !data?.length)
      return { status: "error", message: duplicateMessage(error?.code), values };
  } else {
    const { data, error } = await supabase
      .from("products")
      .insert({ ...row, market_id: seller.marketId, seller_id: seller.id })
      .select("id")
      .single();
    if (error) return { status: "error", message: duplicateMessage(error.code), values };
    id = data.id;
    const { error: invError } = await supabase.from("inventory").insert({
      product_id: id,
      market_id: seller.marketId,
      stock_mode: input.stockMode,
      on_hand: input.stockMode === "tracked" ? input.onHand : 0,
      is_available: input.isAvailable,
    });
    if (invError)
      return {
        status: "error",
        message: "Saved the item but not its stock. Edit it to retry.",
        values,
      };
  }

  if (productId) {
    // Availability is changed by the one-tap toggle on the edit page, not by this form.
    const { error: invError } = await supabase
      .from("inventory")
      .update({
        stock_mode: input.stockMode,
        on_hand: input.stockMode === "tracked" ? input.onHand : 0,
        ...(formData.get("availabilityField") === "1" ? { is_available: input.isAvailable } : {}),
      })
      .eq("product_id", id);
    if (invError) {
      return {
        status: "error",
        message:
          invError.code === "23514"
            ? "Quantity is less than what students have already ordered."
            : "Could not update stock.",
        values,
      };
    }
  }

  if (seller.kind === "restaurant" && id) {
    await supabase.from("product_menu_tags").delete().eq("product_id", id);
    if (input.tagIds.length) {
      await supabase
        .from("product_menu_tags")
        .insert(
          input.tagIds.map((t) => ({ product_id: id, menu_tag_id: t, market_id: seller.marketId })),
        );
    }
  }

  revalidatePath("/seller/inventory");
  revalidatePath("/mart", "layout");
  revalidatePath("/food", "layout");
  redirect(`/seller/inventory?saved=${encodeURIComponent(input.name)}`);
}

function duplicateMessage(code: string | undefined) {
  return code === "23505"
    ? "Another item in your shop already has this barcode."
    : "Could not save the item. Try again.";
}

export async function setShopOpenAction(
  open: boolean,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { supabase, seller } = await currentSeller();
  if (!seller) return { ok: false, message: "Your account isn’t linked to a shop." };
  const { error } = await supabase.from("sellers").update({ is_open: open }).eq("id", seller.id);
  if (error) return { ok: false, message: "Couldn’t save. Check your connection and try again." };
  revalidatePath("/seller", "layout");
  revalidatePath("/mart", "layout");
  revalidatePath("/food", "layout");
  return { ok: true };
}
