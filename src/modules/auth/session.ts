import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { loginPathFor } from "@/lib/redirects";
import type { AppRole, Viewer } from "./types";

/**
 * The verified user id from the session cookie, or null. The token is checked locally against
 * the project's signing key, so this costs no database round trip.
 */
export const getSessionUserId = cache(async (): Promise<string | null> => {
  await connection();
  if (!isSupabaseConfigured()) return null;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  return typeof userId === "string" ? userId : null;
});

/**
 * The signed-in user with profile and roles in the current market, or null.
 * Identity comes from verified JWT claims; roles from the database (RLS).
 * Once per request (React cache); profile and roles are read together.
 */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const userId = await getSessionUserId();
  if (!userId) return null;

  const supabase = await createSupabaseServerClient();
  const [{ data: profile }, { data: roles }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, email, full_name, phone, market_id, last_workspace")
      .eq("id", userId)
      .maybeSingle(),
    supabase.from("market_roles").select("role, market_id").eq("user_id", userId),
  ]);
  if (!profile) return null;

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
});

/** Redirects to login when signed out. */
export async function requireViewer(currentPath: string): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(loginPathFor(currentPath));
  return viewer;
}

export function hasRole(viewer: Viewer | null, role: AppRole): boolean {
  return Boolean(viewer?.roles.includes(role));
}
