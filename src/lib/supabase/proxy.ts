import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";

/**
 * Refreshes the Supabase session cookie on every request and returns the
 * verified user id (from the JWT claims), or null when signed out.
 */
export async function updateSession(
  request: NextRequest,
  extraHeaders: Record<string, string> = {},
) {
  const headers = new Headers(request.headers);
  for (const [k, v] of Object.entries(extraHeaders)) headers.set(k, v);
  const next = () => NextResponse.next({ request: { headers } });
  let response = next();

  if (!isSupabaseConfigured()) {
    return { response, userId: null as string | null };
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          headers.set("cookie", request.cookies.toString());
          response = next();
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // Do not run code between createServerClient and getClaims (session refresh).
  const { data } = await supabase.auth.getClaims();
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : null;

  return { response, userId };
}
