import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getPublicEnv, isSupabaseConfigured } from "@/lib/env";

/**
 * GET /api/health
 * Confirms the app is running and can read the current market from the database.
 */
export async function GET() {
  if (!isSupabaseConfigured()) {
    return Response.json(
      { status: "degraded", database: "not_configured" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const { NEXT_PUBLIC_MARKET_SLUG: slug } = getPublicEnv();
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("markets")
      .select("name, slug")
      .eq("slug", slug)
      .maybeSingle();

    if (error) throw error;

    return Response.json(
      { status: data ? "ok" : "degraded", database: "connected", market: data ?? null },
      { status: data ? 200 : 503, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Health check failed", error);
    return Response.json(
      { status: "error", database: "unreachable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
