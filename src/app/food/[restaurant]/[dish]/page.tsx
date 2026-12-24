import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DietMark } from "@/components/shop/diet-mark";
import { ProductVisual } from "@/components/shop/product-visual";
import { formatPaise } from "@/lib/money";
import { getProductWithOptions, getSellerBySlug } from "@/modules/catalogue/queries";
import { getCurrentMarket } from "@/modules/markets/queries";
import { DishForm } from "./dish-form";

export const metadata: Metadata = { title: "Customise" };

export default async function DishPage({
  params,
  searchParams,
}: PageProps<"/food/[restaurant]/[dish]">) {
  const [{ restaurant: slug, dish }, sp] = await Promise.all([params, searchParams]);
  const market = await getCurrentMarket();
  if (!market || !/^[0-9a-f-]{36}$/.test(dish)) notFound();

  const [restaurant, detail] = await Promise.all([
    getSellerBySlug(market.id, slug, "restaurant"),
    getProductWithOptions(dish),
  ]);
  if (!restaurant || !detail || detail.product.sellerId !== restaurant.id) notFound();

  const { product, groups } = detail;
  const backHref = `/food/${slug}${typeof sp.tag === "string" ? `?tag=${encodeURIComponent(sp.tag)}` : ""}`;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link
        href={backHref}
        className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-action"
      >
        ← Back to {restaurant.name}
      </Link>

      <div className="grid gap-4 md:grid-cols-2">
        <ProductVisual
          name={product.name}
          illustration={product.illustration}
          imageUrl={product.imageUrl}
          size="lg"
        />
        <div className="space-y-2">
          <h1 className="flex items-start gap-2 text-xl font-bold">
            {product.diet ? <DietMark diet={product.diet} /> : null}
            {product.name}
          </h1>
          <p className="text-sm text-muted">
            {restaurant.name}
            {product.packSize ? ` · ${product.packSize}` : ""}
          </p>
          {product.description ? <p>{product.description}</p> : null}
          <p className="font-bold">From {formatPaise(product.pricePaise)}</p>
        </div>
      </div>

      <DishForm
        productId={product.id}
        productName={product.name}
        basePaise={product.pricePaise}
        available={product.available}
        shopOpen={restaurant.isOpen}
        groups={groups}
        returnHref={backHref}
      />
    </div>
  );
}
