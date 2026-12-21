import { afterEach, describe, expect, it, vi } from "vitest";
import { EnvError, getPublicEnv, isSupabaseConfigured } from "@/lib/env";
import { formatDay, formatTime } from "@/lib/time";

describe("env", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("reports missing Supabase variables clearly", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    expect(isSupabaseConfigured()).toBe(false);
    expect(() => getPublicEnv()).toThrow(EnvError);
  });

  it("parses valid variables and defaults the market", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    vi.stubEnv("NEXT_PUBLIC_MARKET_SLUG", undefined);
    expect(getPublicEnv().NEXT_PUBLIC_MARKET_SLUG).toBe("nit-goa");
  });
});

describe("time", () => {
  it("formats in India time regardless of server timezone", () => {
    const date = new Date("2026-12-18T09:30:00Z"); // 3:00 PM IST
    expect(formatTime(date)).toBe("3:00 PM");
    expect(formatDay(date)).toMatch(/18 Dec/);
  });
});
