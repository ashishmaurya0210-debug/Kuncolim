"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fieldErrors } from "@/modules/auth/schemas";
import { getViewer, hasRole } from "@/modules/auth/session";
import type { FormState } from "@/modules/auth/types";
import { AD_IMAGE_MAX_BYTES, AD_IMAGE_TYPES, adSchema } from "./schemas";

async function requireAdmin() {
  const viewer = await getViewer();
  if (!viewer || !hasRole(viewer, "admin") || !viewer.marketId) return null;
  return viewer as typeof viewer & { marketId: string };
}

function text(fd: FormData, k: string) {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
}

function refresh() {
  revalidatePath("/admin/ads");
  revalidatePath("/mart", "layout");
  revalidatePath("/food", "layout");
}

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export async function createAdAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  if (!admin) return { status: "error", message: "Only admins can add ads." };

  const values = {
    placement: text(fd, "placement"),
    title: text(fd, "title"),
    subtitle: text(fd, "subtitle"),
    ctaLabel: text(fd, "ctaLabel"),
    linkPath: text(fd, "linkPath"),
    startsAt: text(fd, "startsAt"),
    endsAt: text(fd, "endsAt"),
  };
  const parsed = adSchema.safeParse({ ...values, active: fd.get("active") === "on" });
  if (!parsed.success) {
    return { status: "error", fields: fieldErrors(parsed.error), values };
  }

  const supabase = await createSupabaseServerClient();

  // Optional picture → public bucket "ad-images/<market>/<random>.<ext>" (admins only, RLS).
  let imageUrl: string | null = null;
  const file = fd.get("image");
  if (file instanceof File && file.size > 0) {
    if (!(AD_IMAGE_TYPES as readonly string[]).includes(file.type)) {
      return { status: "error", fields: { image: "Use a JPG, PNG or WebP picture." }, values };
    }
    if (file.size > AD_IMAGE_MAX_BYTES) {
      return { status: "error", fields: { image: "The picture must be 2 MB or smaller." }, values };
    }
    const path = `${admin.marketId}/${crypto.randomUUID()}.${EXT[file.type]}`;
    const { error: upErr } = await supabase.storage
      .from("ad-images")
      .upload(path, file, { contentType: file.type, upsert: false });
    if (upErr) {
      return { status: "error", fields: { image: "The picture could not be uploaded." }, values };
    }
    imageUrl = supabase.storage.from("ad-images").getPublicUrl(path).data.publicUrl;
  }

  const a = parsed.data;
  const { error } = await supabase.from("ads").insert({
    market_id: admin.marketId,
    placement: a.placement,
    title: a.title,
    subtitle: a.subtitle,
    cta_label: a.ctaLabel,
    link_path: a.linkPath,
    image_url: imageUrl,
    active: a.active,
    starts_at: a.startsAt,
    ends_at: a.endsAt,
  });
  if (error) return { status: "error", message: "The ad could not be saved. Try again.", values };

  refresh();
  return {
    status: "success",
    message: a.active ? "Ad added and showing." : "Ad added (turned off).",
  };
}

export async function setAdActiveAction(id: string, active: boolean): Promise<{ ok: boolean }> {
  const admin = await requireAdmin();
  if (!admin || !z.uuid().safeParse(id).success) return { ok: false };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("ads")
    .update({ active })
    .eq("id", id)
    .eq("market_id", admin.marketId)
    .select("id");
  if (error || !data?.length) return { ok: false };
  refresh();
  return { ok: true };
}

export async function deleteAdAction(id: string): Promise<{ ok: boolean }> {
  const admin = await requireAdmin();
  if (!admin || !z.uuid().safeParse(id).success) return { ok: false };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("ads")
    .delete()
    .eq("id", id)
    .eq("market_id", admin.marketId)
    .select("image_url");
  if (error || !data?.length) return { ok: false };

  // Remove the picture too (best effort; the ad is already gone).
  const url = data[0].image_url as string | null;
  const marker = "/object/public/ad-images/";
  if (url?.includes(marker)) {
    await supabase.storage.from("ad-images").remove([url.split(marker)[1]]);
  }
  refresh();
  return { ok: true };
}
