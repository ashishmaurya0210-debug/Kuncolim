import { AccessDenied } from "@/components/access-denied";
import { hasRole, requireViewer } from "@/modules/auth/session";
import { AdminNav, AdminSubnav } from "./admin-nav";

// Server-side role check. The proxy only ensures the user is signed in.
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const viewer = await requireViewer("/admin");
  if (!hasRole(viewer, "admin")) return <AccessDenied area="admin workspace" />;
  return (
    <div className="flex flex-col gap-4 md:flex-row">
      <AdminNav />
      <div className="min-w-0 flex-1 space-y-4">
        <AdminSubnav />
        {children}
      </div>
    </div>
  );
}
