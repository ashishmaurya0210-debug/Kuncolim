import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { ProductVisual } from "@/components/shop/product-visual";
import { formatPaise } from "@/lib/money";
import { requireViewer } from "@/modules/auth/session";
import { findProductIdByBarcode, getInventory, getMySeller } from "@/modules/seller/queries";
import { AvailabilityToggle, QuantityEditor } from "./stock-controls";
import { InventoryScan } from "./inventory-scan";

export const metadata: Metadata = { title: "Inventory" };

export default async function InventoryPage({ searchParams }: PageProps<"/seller/inventory">) {
  const viewer = await requireViewer("/seller/inventory");
  const seller = await getMySeller(viewer.id);
  if (!seller) redirect("/seller");
  const sp = await searchParams;

  // Barcode scan: open the item, or offer to create it with this barcode.
  const scanned = typeof sp.barcode === "string" ? sp.barcode.trim().slice(0, 32) : "";
  if (scanned) {
    const id = await findProductIdByBarcode(seller.id, scanned);
    if (id) redirect(`/seller/inventory/${id}?scanned=1`);
  }

  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 60) : "";
  const rows = await getInventory(seller.id, q);
  const saved = typeof sp.saved === "string" ? sp.saved : null;

  return (
    <div className="space-y-4">
      <h1 className="sr-only">Inventory</h1>
      {saved ? (
        <p role="status" className="rounded-xl bg-action-soft px-4 py-3 text-sm">
          Saved <strong>{saved}</strong>.
        </p>
      ) : null}

      {scanned ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/40 bg-amber-50 px-4 py-3">
          <p className="text-sm">
            No item in your shop has barcode <strong>{scanned}</strong>.
          </p>
          <Link
            href={`/seller/inventory/new?barcode=${encodeURIComponent(scanned)}`}
            className="min-h-10 content-center rounded-lg bg-action px-3 text-sm font-semibold text-action-foreground"
          >
            Add it as a new item
          </Link>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <form action="/seller/inventory" role="search" className="flex min-w-60 flex-1 gap-2">
          <label htmlFor="inv-search" className="sr-only">
            Search your items
          </label>
          <input
            id="inv-search"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Name or barcode"
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-white px-4"
          />
          <button
            type="submit"
            className="min-h-11 rounded-xl bg-[#172918] px-4 font-semibold text-white"
          >
            Search
          </button>
        </form>
        <InventoryScan />
        <Link
          href="/seller/inventory/new"
          className="inline-flex min-h-11 items-center rounded-xl bg-action px-4 font-semibold text-action-foreground"
        >
          + Add item
        </Link>
      </div>

      {rows.length === 0 ? (
        <EmptyState title={q ? "No matching items" : "No items yet"}>
          {q ? "Try another search." : "Add your first item to start selling."}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
          {rows.map((r) => (
            <li
              key={r.productId}
              className={
                "grid grid-cols-[auto_1fr] items-center gap-3 p-3 md:grid-cols-[auto_1fr_auto_auto] " +
                (r.active ? "" : "opacity-60")
              }
            >
              <ProductVisual
                name={r.name}
                illustration={r.illustration}
                imageUrl={r.imageUrl}
                size="sm"
              />
              <div className="min-w-0">
                <Link
                  href={`/seller/inventory/${r.productId}`}
                  className="font-semibold underline-offset-4 hover:underline"
                >
                  {r.name}
                </Link>
                <p className="text-xs text-muted">
                  {[
                    r.packSize,
                    formatPaise(r.pricePaise),
                    r.categoryName,
                    r.active ? null : "Hidden from students",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {r.stockMode === "tracked" ? (
                  <p className="text-xs text-muted">
                    Free {r.free} · Reserved {r.reserved} · Approved {r.approved}
                  </p>
                ) : null}
              </div>
              <div className="col-span-2 flex items-center justify-between gap-3 md:col-span-2 md:justify-end">
                {r.stockMode === "tracked" ? (
                  <QuantityEditor
                    productId={r.productId}
                    name={r.name}
                    onHand={r.onHand}
                    minimum={r.reserved + r.approved}
                  />
                ) : (
                  <span className="text-xs text-muted">Not counted</span>
                )}
                <AvailabilityToggle
                  productId={r.productId}
                  name={r.name}
                  available={r.isAvailable}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
