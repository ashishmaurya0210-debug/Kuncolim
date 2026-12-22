import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";
import { isProtectedPath, loginPathFor } from "@/lib/redirects";
import { MODE_HEADER, modeFromPath } from "@/lib/mode";
import { workspaceFromPath } from "@/lib/workspace";

export async function proxy(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl;

  // An expired or reused email link that Supabase sent to some page other than
  // /auth/callback: show the friendly "link expired" page instead.
  if (searchParams.has("error_code") && pathname !== "/auth/error") {
    return NextResponse.redirect(new URL("/auth/error", request.nextUrl));
  }

  const mode = workspaceFromPath(pathname) ? "mart" : modeFromPath(pathname);
  const { response, userId } = await updateSession(request, { [MODE_HEADER]: mode });

  if (!userId && isProtectedPath(pathname)) {
    const url = request.nextUrl.clone();
    const target = new URL(loginPathFor(pathname + search), url);
    const redirect = NextResponse.redirect(target);
    // Keep any refreshed/cleared auth cookies.
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }

  return response;
}

export const config = {
  matcher: [
    // Everything except static files, images and the health check.
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|api/health|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
