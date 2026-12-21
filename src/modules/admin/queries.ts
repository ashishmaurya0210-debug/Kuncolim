import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Row = Record<string, unknown>;

export type AdminSellerRow = {
  id: string;
  name: string;
  slug: string;
  kind: "mart" | "restaurant";
  status: "invited" | "active" | "suspended";
  isOpen: boolean;
  department: string | null;
  members: string[];
  productCount: number;
};

export async function listSellers(marketId: string): Promise<AdminSellerRow[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("sellers")
    .select(
      "id, name, slug, kind, status, is_open, department_assignments(active, departments(name)), seller_memberships(profiles(email)), products(count)",
    )
    .eq("market_id", marketId)
    .order("kind")
    .order("name");
  if (error) throw error;
  return (data ?? []).map((s: Row) => {
    const a = ((s.department_assignments as Row[]) ?? []).find((x) => x.active);
    const dept = a ? (Array.isArray(a.departments) ? a.departments[0] : a.departments) : null;
    const members = ((s.seller_memberships as Row[]) ?? [])
      .map((m) => (Array.isArray(m.profiles) ? m.profiles[0] : m.profiles) as Row | null)
      .map((p) => (p?.email as string) ?? null)
      .filter((e): e is string => Boolean(e));
    const count = ((s.products as Row[]) ?? [])[0]?.count;
    return {
      id: s.id as string,
      name: s.name as string,
      slug: s.slug as string,
      kind: s.kind as AdminSellerRow["kind"],
      status: s.status as AdminSellerRow["status"],
      isOpen: Boolean(s.is_open),
      department: ((dept as Row | null)?.name as string) ?? null,
      members,
      productCount: Number(count ?? 0),
    };
  });
}

export async function listDepartmentsWithSeller(marketId: string) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("departments")
    .select("id, name, department_assignments(active, sellers(name))")
    .eq("market_id", marketId)
    .order("sort_order");
  return (data ?? []).map((d: Row) => {
    const a = ((d.department_assignments as Row[]) ?? []).find((x) => x.active);
    const s = a ? ((Array.isArray(a.sellers) ? a.sellers[0] : a.sellers) as Row | null) : null;
    return { id: d.id as string, name: d.name as string, sellerName: (s?.name as string) ?? null };
  });
}

export async function listMarketPeople(marketId: string) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("market_roles")
    .select("role, profiles!market_roles_user_id_fkey(email, full_name)")
    .eq("market_id", marketId)
    .in("role", ["admin", "seller"]);
  if (error) throw error;
  return (data ?? []).map((r: Row) => {
    const p = (Array.isArray(r.profiles) ? r.profiles[0] : r.profiles) as Row | null;
    return {
      role: r.role as string,
      email: (p?.email as string) ?? "",
      name: (p?.full_name as string) ?? null,
    };
  });
}
