import { AccessDenied } from "@/components/access-denied";
import { hasRole, requireViewer } from "@/modules/auth/session";

// Server-side role check. The proxy only ensures the user is signed in.
export default async function SellerLayout({ children }: LayoutProps<"/seller">) {
  const viewer = await requireViewer("/seller");
  if (!hasRole(viewer, "seller")) return <AccessDenied area="seller workspace" />;
  return <>{children}</>;
}
