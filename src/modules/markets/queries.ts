import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getPublicEnv, isSupabaseConfigured } from "@/lib/env";

export type MarketSummary = {
  id: string;
  name: string;
  slug: string;
  timezone: string;
};

// The market row (id, name, slug, time zone) never changes while the app runs, so each server
// instance keeps it for a few minutes instead of asking the database on every page.
const MARKET_MEMO_MS = 5 * 60_000;
let marketMemo: { value: MarketSummary; at: number } | null = null;

/** The market this deployment serves, or null if the database is unavailable. */
export const getCurrentMarket = cache(async (): Promise<MarketSummary | null> => {
  // Always read per request (never at build time). Must stay outside the try
  // block so Next.js can see that the page is request-time.
  await connection();
  if (!isSupabaseConfigured()) return null;
  if (marketMemo && Date.now() - marketMemo.at < MARKET_MEMO_MS) return marketMemo.value;

  try {
    const { NEXT_PUBLIC_MARKET_SLUG: slug } = getPublicEnv();
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("markets")
      .select("id, name, slug, timezone")
      .eq("slug", slug)
      .maybeSingle();
    if (error) throw error;
    if (data) marketMemo = { value: data, at: Date.now() };
    return data;
  } catch (error) {
    console.error("Could not load current market", error);
    return null;
  }
});
