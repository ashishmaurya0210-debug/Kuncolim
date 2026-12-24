import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { MapPinIcon } from "@/components/icons";
import { ProductCard } from "@/components/shop/product-card";
import { formatDistance } from "@/modules/catalogue/logic";
import { getMenuTags, getSellerBySlug, getSellerProducts } from "@/modules/catalogue/queries";
import { getCurrentMarket } from "@/modules/markets/queries";
import { getShopContext } from "@/modules/shop/context";

export async function generateMetadata({
  params,
}: PageProps<"/food/[restaurant]">): Promise<Metadata> {
  const { restaurant } = await params;
  return { title: restaurant.replace(/-/g, " ") };
}

export default async function RestaurantPage({
  params,
  searchParams,
}: PageProps<"/food/[restaurant]">) {
  const [{ restaurant: slug }, sp] = await Promise.all([params, searchParams]);
  const market = await getCurrentMarket();
  if (!market) notFound();

  // Round 1: the shopper, the restaurant and the menu tags together; round 2: the dishes.
  const [{ cart, saved }, restaurant, tags] = await Promise.all([
    getShopContext(),
    getSellerBySlug(market.id, slug, "restaurant"),
    getMenuTags(market.id),
  ]);
  if (!restaurant) notFound();
  const products = await getSellerProducts(restaurant.id);
  const tag = typeof sp.tag === "string" ? (tags.find((t) => t.slug === sp.tag) ?? null) : null;
  // Category-first path keeps the filter until the student asks for the full menu (brief §05).
  const dishes = tag ? products.filter((p) => p.tagSlugs.includes(tag.slug)) : products;
  const tagQuery = tag ? `?tag=${tag.slug}` : "";

  return (
    <div className="space-y-4">
      <Link
        href={`/food${tagQuery}`}
        className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-action"
      >
        ← {tag ? `${tag.name} restaurants` : "All restaurants"}
      </Link>

      <header className="overflow-hidden rounded-2xl border border-line bg-white">
        <div aria-hidden="true" className="grid h-28 place-items-center bg-filter text-6xl sm:h-36">
          {restaurant.illustration}
        </div>
        <div className="flex flex-wrap items-start justify-between gap-2 p-4">
          <div className="space-y-1">
            <h1 className="text-xl font-bold">{restaurant.name}</h1>
            <p className="text-sm text-muted">{restaurant.description}</p>
            <p className="flex items-center gap-1 text-xs text-muted">
              <MapPinIcon className="size-3.5" />
              {[restaurant.locationLabel, formatDistance(restaurant.distanceM)]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          {restaurant.rating != null ? (
            <span className="rounded-md bg-rating px-2 py-1 text-sm font-bold text-white">
              ★ {restaurant.rating.toFixed(1)}
            </span>
          ) : null}
        </div>
      </header>

      {tag ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-filter px-4 py-3">
          <p className="text-sm">
            Showing <strong>{tag.name.toLowerCase()}</strong> only
          </p>
          <Link
            href={`/food/${slug}`}
            className="min-h-10 content-center text-sm font-bold text-action underline"
          >
            Full menu
          </Link>
        </div>
      ) : null}

      <section aria-labelledby="menu-heading" className="space-y-3">
        <h2 id="menu-heading" className="text-lg font-bold">
          {tag ? tag.name : "Menu"}
        </h2>
        {dishes.length === 0 ? (
          <EmptyState title="No dishes here">Try the full menu.</EmptyState>
        ) : (
          <ul className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-4">
            {dishes.map((p) => (
              <li key={p.id}>
                <ProductCard
                  product={p}
                  saved={saved.has(p.id)}
                  cartItemId={cart.simpleQuantities[p.id]?.itemId ?? null}
                  quantity={cart.simpleQuantities[p.id]?.quantity ?? 0}
                  customiseHref={p.hasOptions ? `/food/${slug}/${p.id}${tagQuery}` : null}
                  shopOpen={restaurant.isOpen}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
