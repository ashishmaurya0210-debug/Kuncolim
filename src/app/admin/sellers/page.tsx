import type { Metadata } from "next";
import { requireViewer } from "@/modules/auth/session";
import { listDepartmentsWithSeller, listMarketPeople, listSellers } from "@/modules/admin/queries";
import { CreateSellerForm, InviteForm } from "./forms";

export const metadata: Metadata = { title: "Sellers" };

const statusStyle = {
  active: "bg-action-soft text-success",
  invited: "bg-amber-50 text-warning",
  suspended: "bg-red-50 text-danger",
} as const;

export default async function AdminSellersPage() {
  const viewer = await requireViewer("/admin/sellers");
  const marketId = viewer.marketId!;
  const [sellers, departments, people] = await Promise.all([
    listSellers(marketId),
    listDepartmentsWithSeller(marketId),
    listMarketPeople(marketId),
  ]);
  const admins = people.filter((p) => p.role === "admin");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Shops and owners</h1>
        <p className="text-sm text-muted">
          Every shop, who runs it, and invitations for new shop owners or admins.
        </p>
      </div>
      {sellers.some((s) => s.status === "active" && s.members.length === 0) ? (
        <p role="note" className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm">
          Shops marked <strong>No owner account</strong> can&rsquo;t decide their own deliveries;
          you decide them under Today → Needs action. Invite each owner below.
        </p>
      ) : null}

      <section aria-labelledby="shops-heading" className="space-y-2">
        <h2 id="shops-heading" className="font-bold">
          Shops ({sellers.length})
        </h2>
        <div className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="border-b border-line bg-surface text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Shop</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Owner login</th>
                <th className="px-4 py-3 text-right">Items</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {sellers.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3 font-semibold">{s.name}</td>
                  <td className="px-4 py-3">
                    {s.kind === "mart" ? `Mart · ${s.department ?? "—"}` : "Restaurant"}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-1 text-xs font-semibold ${statusStyle[s.status]}`}
                    >
                      {s.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-muted">
                    {s.members.join(", ") || (
                      <span className="font-semibold text-amber-700">No owner account</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">{s.productCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section
          aria-labelledby="add-heading"
          className="space-y-3 rounded-2xl border border-line bg-white p-4"
        >
          <h2 id="add-heading" className="font-bold">
            Add a shop
          </h2>
          <CreateSellerForm departments={departments} />
        </section>
        <section
          aria-labelledby="invite-heading"
          className="space-y-3 rounded-2xl border border-line bg-white p-4"
        >
          <h2 id="invite-heading" className="font-bold">
            Invite a seller or admin
          </h2>
          <InviteForm sellers={sellers.map((s) => ({ id: s.id, name: s.name }))} />
          <p className="text-xs text-muted">
            Current admins: {admins.map((a) => a.email).join(", ")}
          </p>
        </section>
      </div>
    </div>
  );
}
