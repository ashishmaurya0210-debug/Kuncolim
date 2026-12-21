import type { AppRole } from "@/modules/auth/types";

/** Which workspace a URL belongs to (null = the student shopping app). */
export function workspaceFromPath(pathname: string): "seller" | "admin" | null {
  if (pathname === "/seller" || pathname.startsWith("/seller/")) return "seller";
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return "admin";
  return null;
}

export const WORKSPACE_HOME: Record<AppRole, string> = {
  student: "/mart",
  seller: "/seller",
  admin: "/admin",
};

/**
 * Where to land after sign-in: the workspace used last if the person still has
 * that role, otherwise their main one (admin > seller > student).
 */
export function landingPath(roles: AppRole[], last: AppRole | null): string {
  if (last && roles.includes(last)) return WORKSPACE_HOME[last];
  if (roles.includes("admin")) return WORKSPACE_HOME.admin;
  if (roles.includes("seller")) return WORKSPACE_HOME.seller;
  return WORKSPACE_HOME.student;
}
