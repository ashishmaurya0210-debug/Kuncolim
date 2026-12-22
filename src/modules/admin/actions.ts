"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/site-url";
import { fieldErrors } from "@/modules/auth/schemas";
import { getViewer, hasRole } from "@/modules/auth/session";
import type { FormState } from "@/modules/auth/types";

async function requireAdmin() {
  const viewer = await getViewer();
  if (!viewer || !hasRole(viewer, "admin") || !viewer.marketId) return null;
  return viewer as typeof viewer & { marketId: string };
}

function text(fd: FormData, k: string) {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
}

const sellerSchema = z.object({
  name: z.string().trim().min(2, { error: "Enter the shop name." }).max(80),
  kind: z.enum(["mart", "restaurant"]),
  departmentId: z.union([z.uuid(), z.literal("").transform(() => null)]),
  locationLabel: z
    .string()
    .trim()
    .max(80)
    .transform((v) => v || null),
  distanceM: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .pipe(z.number().int().min(0).max(50000).nullable()),
  illustration: z
    .string()
    .trim()
    .max(16)
    .transform((v) => v || null),
});

/** Admin adds a shop. Mart shops must take a department with no active seller (pilot rule). */
export async function createSellerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  if (!admin) return { status: "error", message: "Only admins can add shops." };

  const values = Object.fromEntries(
    ["name", "kind", "departmentId", "locationLabel", "distanceM", "illustration"].map((k) => [
      k,
      text(formData, k),
    ]),
  );
  const parsed = sellerSchema.safeParse(values);
  if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error), values };
  const input = parsed.data;
  if (input.kind === "mart" && !input.departmentId) {
    return {
      status: "error",
      fields: { departmentId: "Choose a department for a Mart shop." },
      values,
    };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_create_seller", {
    p_name: input.name,
    p_kind: input.kind,
    p_department_id: input.kind === "mart" ? input.departmentId : null,
    p_location_label: input.locationLabel ?? "",
    p_distance_m: input.distanceM,
    p_illustration: input.illustration ?? "",
  });
  if (error) {
    if (error.code === "23505") {
      return {
        status: "error",
        fields: {
          departmentId:
            "This department already has an active shop. During the pilot each department has one.",
        },
        values,
      };
    }
    return { status: "error", message: "Could not add the shop. Try again.", values };
  }

  revalidatePath("/admin", "layout");
  return {
    status: "success",
    message: `Added ${input.name}. Invite the shop owner below to activate it.`,
  };
}

const inviteSchema = z
  .object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.email({ error: "Enter a valid email address." })),
    role: z.enum(["seller", "admin"]),
    sellerId: z.union([z.uuid(), z.literal("").transform(() => null)]),
  })
  .refine((v) => v.role !== "seller" || v.sellerId, {
    path: ["sellerId"],
    error: "Choose the shop.",
  });

/**
 * Invite a seller or admin: creates the account with a trusted role (app_metadata),
 * links a seller to their shop, and emails a link to set a password.
 */
export async function inviteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  if (!admin) return { status: "error", message: "Only admins can send invites." };

  const values = {
    email: text(formData, "email"),
    role: text(formData, "role"),
    sellerId: text(formData, "sellerId"),
  };
  const parsed = inviteSchema.safeParse(values);
  if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error), values };
  const { email, role, sellerId } = parsed.data;

  const service = createSupabaseAdminClient();
  if (!service) {
    return {
      status: "error",
      message:
        "Invites need the SUPABASE_SECRET_KEY setting on the server. Add it, then try again.",
      values,
    };
  }

  // The seller must belong to this admin's market.
  if (role === "seller") {
    const supabase = await createSupabaseServerClient();
    const { data: shop } = await supabase
      .from("sellers")
      .select("id")
      .eq("id", sellerId)
      .eq("market_id", admin.marketId)
      .maybeSingle();
    if (!shop) return { status: "error", fields: { sellerId: "Shop not found." }, values };
  }

  const { data: created, error: createError } = await service.auth.admin.createUser({
    email,
    email_confirm: true,
    app_metadata: { market_id: admin.marketId, role },
  });
  if (createError || !created.user) {
    const exists =
      createError?.code === "email_exists" || /already/i.test(createError?.message ?? "");
    return {
      status: "error",
      message: exists
        ? "This email already has a Kuncolim account. Sellers can hold only one role."
        : "Could not create the account. Try again.",
      values,
    };
  }

  if (role === "seller" && sellerId) {
    const { error: memberError } = await service.from("seller_memberships").insert({
      seller_id: sellerId,
      market_id: admin.marketId,
      user_id: created.user.id,
      role: "owner",
    });
    if (memberError)
      return {
        status: "error",
        message: "Account created but not linked to the shop. Contact support.",
        values,
      };
    await service
      .from("sellers")
      .update({ status: "active" })
      .eq("id", sellerId)
      .eq("status", "invited");
  }

  await service.from("audit_logs").insert({
    market_id: admin.marketId,
    actor_id: admin.id,
    action: "user.invite",
    entity: "auth.users",
    entity_id: created.user.id,
    reason: `Invited as ${role}`,
    data: { email, role, seller_id: sellerId },
  });

  // Email a link to choose a password (uses the project's SMTP, e.g. Brevo).
  const siteUrl = await getSiteUrl();
  const supabase = await createSupabaseServerClient();
  const { error: mailError } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${siteUrl}/auth/callback?next=/reset-password`,
  });

  revalidatePath("/admin", "layout");
  return mailError
    ? {
        status: "error",
        message: `Account created for ${email}, but the email failed. Ask them to use “Forgot password”.`,
      }
    : {
        status: "success",
        message: `Invite sent to ${email}. They'll get a link to set a password.`,
      };
}
