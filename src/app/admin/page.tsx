import type { Metadata } from "next";
import Link from "next/link";
import { requireViewer } from "@/modules/auth/session";
import { listDepartmentsWithSeller, listSellers } from "@/modules/admin/queries";

export const metadata: Metadata = { title: "Admin workspace" };

export default async function AdminHomePage() {
  const viewer = await requireViewer("/admin");
  const marketId = viewer.marketId!;
  const [sellers, departments] = await Promise.all([
    listSellers(marketId),
    listDepartmentsWithSeller(marketId),
  ]);
  const active = sellers.filter((s) => s.status === "active");

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Overview</h1>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Active Mart shops", active.filter((s) => s.kind === "mart").length],
          ["Active restaurants", active.filter((s) => s.kind === "restaurant").length],
          ["Awaiting invite", sellers.filter((s) => s.status === "invited").length],
          ["Items listed", sellers.reduce((n, s) => n + s.productCount, 0)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-line bg-white p-4">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="text-2xl font-bold">{value}</dd>
          </div>
        ))}
      </dl>

      <section className="rounded-2xl border border-line bg-white p-4">
        <h2 className="mb-3 font-bold">Mart departments</h2>
        <ul className="divide-y divide-line">
          {departments.map((d) => (
            <li key={d.id} className="flex min-h-11 items-center justify-between">
              <span>{d.name}</span>
              <span className={d.sellerName ? "font-semibold" : "text-danger"}>
                {d.sellerName ?? "No shop yet"}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <Link
        href="/admin/sellers"
        className="inline-flex min-h-12 items-center rounded-xl bg-[#172918] px-5 font-semibold text-white"
      >
        Manage sellers and invites →
      </Link>
    </div>
  );
}
