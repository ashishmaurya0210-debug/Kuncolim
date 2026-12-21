import "server-only";
import { connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getPublicEnv, isSupabaseConfigured } from "@/lib/env";

export type MarketSummary = {
  id: string;
  name: string;
  slug: string;
  timezone: string;
};

/** The market this deployment serves, or null if the database is unavailable. */
export async function getCurrentMarket(): Promise<MarketSummary | null> {
  // Always read per request (never at build time). Must stay outside the try
  // block so Next.js can see that the page is request-time.
  await connection();
  if (!isSupabaseConfigured()) return null;

  try {
    const { NEXT_PUBLIC_MARKET_SLUG: slug } = getPublicEnv();
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("markets")
      .select("id, name, slug, timezone")
      .eq("slug", slug)
      .maybeSingle();
    if (error) throw error;
    return data;
  } catch (error) {
    console.error("Could not load current market", error);
    return null;
  }
}
