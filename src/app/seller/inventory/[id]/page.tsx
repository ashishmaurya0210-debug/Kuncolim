import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireViewer } from "@/modules/auth/session";
import { getEditableProduct, getMySeller, getSellerFormOptions } from "@/modules/seller/queries";
import { ProductForm } from "../product-form";
import { AvailabilityToggle } from "../stock-controls";

export const metadata: Metadata = { title: "Edit item" };

export default async function EditProductPage({
  params,
  searchParams,
}: PageProps<"/seller/inventory/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const viewer = await requireViewer(`/seller/inventory/${id}`);
  const seller = await getMySeller(viewer.id);
  if (!seller) redirect("/seller");
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const [product, options] = await Promise.all([
    getEditableProduct(seller.id, id),
    getSellerFormOptions(seller),
  ]);
  if (!product) notFound();

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {sp.scanned ? (
        <p role="status" className="rounded-xl bg-action-soft px-4 py-3 text-sm">
          Found by barcode.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">{product.name}</h1>
        {/* Quick action first: the common job after a scan is marking it out of stock. */}
        <AvailabilityToggle
          productId={product.id}
          name={product.name}
          available={product.isAvailable}
        />
      </div>
      <ProductForm
        sellerId={seller.id}
        sellerKind={seller.kind}
        categories={options.categories}
        tags={options.tags}
        product={product}
      />
    </div>
  );
}
