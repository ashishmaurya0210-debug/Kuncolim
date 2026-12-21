import "server-only";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { loginPathFor } from "@/lib/redirects";
import type { AppRole, Viewer } from "./types";

/**
 * The signed-in user with profile and roles in the current market, or null.
 * Identity comes from verified JWT claims; roles from the database (RLS).
 */
export async function getViewer(): Promise<Viewer | null> {
  await connection();
  if (!isSupabaseConfigured()) return null;

  const supabase = await createSupabaseServerClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (typeof userId !== "string") return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, full_name, phone, market_id, last_workspace")
    .eq("id", userId)
    .maybeSingle();
  if (!profile) return null;

  const { data: roles } = await supabase
    .from("market_roles")
    .select("role, market_id")
    .eq("user_id", userId);

  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.full_name,
    phone: profile.phone,
    marketId: profile.market_id,
    roles: (roles ?? [])
      .filter((r) => r.market_id === profile.market_id)
      .map((r) => r.role as AppRole),
    lastWorkspace: (profile.last_workspace as AppRole | null) ?? null,
  };
}

/** Redirects to login when signed out. */
export async function requireViewer(currentPath: string): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(loginPathFor(currentPath));
  return viewer;
}

export function hasRole(viewer: Viewer | null, role: AppRole): boolean {
  return Boolean(viewer?.roles.includes(role));
}
