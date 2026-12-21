/** Paths that need a signed-in user. Role checks happen in the page layouts. */
export const PROTECTED_PREFIXES = [
  "/account",
  "/orders",
  "/checkout",
  "/saved",
  "/seller",
  "/admin",
] as const;

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Only allow redirects to a path on this site. Blocks open redirects such as
 * "//evil.example" or "https://evil.example".
 */
export function safeNextPath(next: unknown, fallback = "/mart"): string {
  if (typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (next.startsWith("/auth/")) return fallback;
  return next;
}

export function loginPathFor(nextPath: string): string {
  return `/login?next=${encodeURIComponent(nextPath)}`;
}
