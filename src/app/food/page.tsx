import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { MapPinIcon } from "@/components/icons";
import { SortSelect } from "@/components/shop/sort-select";
import { formatDistance, sortRestaurants } from "@/modules/catalogue/logic";
import { getMenuTags, getRestaurants } from "@/modules/catalogue/queries";
import { getCurrentMarket } from "@/modules/markets/queries";

export const metadata: Metadata = { title: "Food Court" };

export default async function FoodCourtPage({ searchParams }: PageProps<"/food">) {
  const sp = await searchParams;
  const market = await getCurrentMarket();
  if (!market) notFound();

  const tags = await getMenuTags(market.id);
  const tagSlug = typeof sp.tag === "string" && tags.some((t) => t.slug === sp.tag) ? sp.tag : null;
  const sort = sp.sort === "distance" ? "distance" : "rating";
  const activeTag = tags.find((t) => t.slug === tagSlug) ?? null;
  const restaurants = sortRestaurants(await getRestaurants(market.id, tagSlug), sort) as Awaited<
    ReturnType<typeof getRestaurants>
  >;

  return (
    <div className="space-y-5">
      {/* Swipeable category row (brief §03). Only this row scrolls sideways. */}
      <section aria-labelledby="cat-heading" className="space-y-2">
        <h1 id="cat-heading" className="text-lg font-bold">
          Popular categories
        </h1>
        <nav aria-label="Food categories" className="-mx-4 overflow-x-auto px-4 pb-1">
          <ul className="flex min-w-max gap-3">
            {[
              { id: "all", name: "All", slug: null as string | null, illustration: "🍽️" },
              ...tags,
            ].map((t) => {
              const active = (t.slug ?? null) === tagSlug;
              const href = t.slug
                ? `/food?tag=${t.slug}${sort === "distance" ? "&sort=distance" : ""}`
                : "/food";
              return (
                <li key={t.id}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className="flex w-20 flex-col items-center gap-1.5 text-xs font-semibold"
                  >
                    <span
                      aria-hidden="true"
                      className={
                        "grid size-16 place-items-center rounded-full text-3xl " +
                        (active ? "bg-filter ring-2 ring-action" : "bg-surface")
                      }
                    >
                      {t.illustration}
                    </span>
                    <span className={active ? "text-action" : ""}>{t.name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </section>

      <section aria-labelledby="rest-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="rest-heading" className="text-lg font-bold">
            {activeTag ? `Restaurants with ${activeTag.name.toLowerCase()}` : "All restaurants"}
          </h2>
          <SortSelect
            value={sort}
            options={[
              { value: "rating", label: "Rating" },
              { value: "distance", label: "Distance" },
            ]}
          />
        </div>

        {restaurants.length === 0 ? (
          <EmptyState title="No restaurants found">Try another category.</EmptyState>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {restaurants.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/food/${r.slug}${tagSlug ? `?tag=${tagSlug}` : ""}`}
                  className="block overflow-hidden rounded-2xl border border-line bg-white shadow-sm transition hover:shadow-md"
                >
                  <div
                    aria-hidden="true"
                    className="grid h-36 place-items-center bg-filter text-7xl"
                  >
                    {r.illustration}
                  </div>
                  <div className="space-y-1 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-bold">{r.name}</h3>
                      {r.rating != null ? (
                        <span className="rounded-md bg-rating px-1.5 py-0.5 text-xs font-bold text-white">
                          ★ {r.rating.toFixed(1)}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-sm text-muted">
                      {tagSlug ? r.matchingDishes.join(", ") : r.description}
                    </p>
                    <p className="flex items-center gap-1 text-xs text-muted">
                      <MapPinIcon className="size-3.5" />
                      {[r.locationLabel, formatDistance(r.distanceM)].filter(Boolean).join(" · ")}
                    </p>
                    {tagSlug ? (
                      <p className="text-xs font-semibold text-action">
                        {r.matchingDishes.length} {activeTag?.name.toLowerCase()}{" "}
                        {r.matchingDishes.length === 1 ? "dish" : "dishes"}
                      </p>
                    ) : null}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
