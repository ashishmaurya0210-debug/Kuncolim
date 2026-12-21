import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireViewer } from "@/modules/auth/session";
import { getMySeller, getSellerFormOptions } from "@/modules/seller/queries";
import { ProductForm } from "../product-form";

export const metadata: Metadata = { title: "Add item" };

export default async function NewProductPage({ searchParams }: PageProps<"/seller/inventory/new">) {
  const viewer = await requireViewer("/seller/inventory/new");
  const seller = await getMySeller(viewer.id);
  if (!seller) redirect("/seller");
  const { barcode } = await searchParams;
  const { categories, tags } = await getSellerFormOptions(seller);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-xl font-bold">Add an item</h1>
      <ProductForm
        sellerId={seller.id}
        sellerKind={seller.kind}
        categories={categories}
        tags={tags}
        product={null}
        initialBarcode={typeof barcode === "string" ? barcode.slice(0, 32) : undefined}
      />
    </div>
  );
}
