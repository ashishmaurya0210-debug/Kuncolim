import { z } from "zod";

/**
 * Environment variables are validated when first used, not at import time,
 * so `next build` works without real credentials (e.g. in CI).
 */

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  NEXT_PUBLIC_MARKET_SLUG: z.string().min(1).default("nit-goa"),
});

const serverSchema = z.object({
  SUPABASE_SECRET_KEY: z.string().min(1),
});

export type PublicEnv = z.infer<typeof publicSchema>;
export type ServerEnv = z.infer<typeof serverSchema>;

export class EnvError extends Error {
  constructor(issues: string[]) {
    super(`Invalid or missing environment variables: ${issues.join(", ")}`);
    this.name = "EnvError";
  }
}

function parse<T extends z.ZodType>(schema: T, values: Record<string, unknown>): z.infer<T> {
  const result = schema.safeParse(values);
  if (!result.success) {
    throw new EnvError(result.error.issues.map((i) => i.path.join(".")));
  }
  return result.data;
}

/** Variables safe to expose to the browser. Next.js inlines NEXT_PUBLIC_* at build time. */
export function getPublicEnv(): PublicEnv {
  return parse(publicSchema, {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_MARKET_SLUG: process.env.NEXT_PUBLIC_MARKET_SLUG,
  });
}

/** Server-only secrets. Never import this from a client component. */
export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv() must not be called in the browser");
  }
  return parse(serverSchema, { SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY });
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}
