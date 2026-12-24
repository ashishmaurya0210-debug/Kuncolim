import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { FoodIcon } from "@/components/icons";
import { RestaurantCard } from "@/components/shop/restaurant-card";
import { SortSelect } from "@/components/shop/sort-select";
import { SponsoredAd } from "@/components/shop/sponsored-ad";
import { getLiveAd } from "@/modules/ads/queries";
import { sortRestaurants } from "@/modules/catalogue/logic";
import { getMenuTags, getRestaurants } from "@/modules/catalogue/queries";
import { getCurrentMarket } from "@/modules/markets/queries";
import { getDropPoints, getSelectedDropPoint } from "@/modules/pickup/queries";
import { getRunSummaries } from "@/modules/runs/queries";

export const metadata: Metadata = { title: "Food Court" };

export default async function FoodCourtPage({ searchParams }: PageProps<"/food">) {
  const sp = await searchParams;
  const market = await getCurrentMarket();
  if (!market) notFound();

  const query = typeof sp.q === "string" ? sp.q.trim().slice(0, 60) : "";
  const askedTag = typeof sp.tag === "string" ? sp.tag : null;
  // Round 1: menu tags, ad, pickup points and restaurants together. The tag in the address is
  // checked against the real tags afterwards (an unknown tag just shows all restaurants).
  const [tags, ad, dropPoints, tagged] = await Promise.all([
    getMenuTags(market.id),
    getLiveAd(market.id, "food"),
    getDropPoints(market.id),
    getRestaurants(market.id, askedTag, query),
  ]);
  const tagSlug = askedTag && tags.some((t) => t.slug === askedTag) ? askedTag : null;
  const sort = sp.sort === "distance" ? "distance" : "rating";
  const activeTag = tags.find((t) => t.slug === tagSlug) ?? null;
  const restaurants = sortRestaurants(
    askedTag && !tagSlug ? await getRestaurants(market.id, null, query) : tagged,
    sort,
  ) as Awaited<ReturnType<typeof getRestaurants>>;
  const dropPoint = await getSelectedDropPoint(dropPoints);
  // Round 2: each restaurant's next delivery.
  const runs = await getRunSummaries(
    market.id,
    restaurants.map((r) => r.id),
    dropPoint?.id ?? null,
    market.timezone,
  );

  const heading = query
    ? `Results for “${query}”`
    : activeTag
      ? `Restaurants with ${activeTag.name.toLowerCase()}`
      : "All restaurants";

  return (
    <div className="flex gap-6">
      <div className="min-w-0 flex-1 space-y-4 md:space-y-6">
        {/* Swipeable category row (brief §03). Only this row scrolls sideways. */}
        <section
          aria-labelledby="cat-heading"
          className="space-y-3 border-b border-line pb-4 md:pb-6"
        >
          <h1 id="cat-heading" className="text-lg font-bold md:text-2xl">
            Popular categories
          </h1>
          <nav
            aria-label="Food categories"
            className="-mx-4 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0"
          >
            <ul className="flex min-w-max gap-3 p-1 md:gap-6">
              {[
                {
                  id: "all",
                  name: "All",
                  slug: null as string | null,
                  illustration: null as string | null,
                  imageUrl: null as string | null,
                },
                ...tags,
              ].map((t) => {
                const active = (t.slug ?? null) === tagSlug && !query;
                const href = t.slug
                  ? `/food?tag=${t.slug}${sort === "distance" ? "&sort=distance" : ""}`
                  : "/food";
                return (
                  <li key={t.id}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className="flex w-[72px] flex-col items-center gap-2 text-center text-sm font-semibold md:w-24 md:text-base"
                    >
                      <span
                        aria-hidden="true"
                        className={
                          "grid size-[72px] place-items-center overflow-hidden rounded-full text-4xl md:size-24 md:text-5xl " +
                          (active ? "bg-chip-ring-bg text-action ring-2 ring-action" : "bg-surface")
                        }
                      >
                        {t.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={t.imageUrl} alt="" className="size-full object-cover" />
                        ) : t.slug ? (
                          t.illustration
                        ) : (
                          <FoodIcon className="size-8 md:size-10" />
                        )}
                      </span>
                      <span className={active ? "text-action" : ""}>{t.name}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </section>

        <section aria-labelledby="rest-heading" className="space-y-3 md:space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="rest-heading" className="text-lg font-bold md:text-2xl">
              {heading}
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
            <EmptyState title="No restaurants found">
              {query ? "Try a different search." : "Try another category."}
            </EmptyState>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2 md:gap-5 2xl:grid-cols-3">
              {restaurants.map((r) => (
                <li key={r.id}>
                  <RestaurantCard
                    restaurant={r}
                    href={`/food/${r.slug}${tagSlug ? `?tag=${tagSlug}` : ""}`}
                    highlight={
                      tagSlug || query
                        ? r.matchingDishes.slice(0, 3).join(", ") +
                          (r.matchingDishes.length > 3 ? "…" : "")
                        : null
                    }
                    run={runs.get(r.id) ?? null}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {ad ? <SponsoredAd ad={ad} /> : null}
    </div>
  );
}
