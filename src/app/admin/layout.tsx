import { AccessDenied } from "@/components/access-denied";
import { hasRole, requireViewer } from "@/modules/auth/session";

// Server-side role check. The proxy only ensures the user is signed in.
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const viewer = await requireViewer("/admin");
  if (!hasRole(viewer, "admin")) return <AccessDenied area="admin workspace" />;
  return <>{children}</>;
}
