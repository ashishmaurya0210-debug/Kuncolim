import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { GridIcon } from "@/components/icons";
import { ProductCard } from "@/components/shop/product-card";
import { DeliveryTimesCard } from "@/components/shop/delivery-times-card";
import { MinimumCard } from "@/components/shop/minimum-card";
import { SortSelect } from "@/components/shop/sort-select";
import { SponsoredAd } from "@/components/shop/sponsored-ad";
import { getLiveAd } from "@/modules/ads/queries";
import { parseSort, sortProducts } from "@/modules/catalogue/logic";
import {
  getDepartments,
  getSellerCategories,
  getSellerProducts,
} from "@/modules/catalogue/queries";
import { SORT_KEYS, SORT_LABELS } from "@/modules/catalogue/types";
import { getDropPoints, getSelectedDropPoint } from "@/modules/pickup/queries";
import { deliverySlots } from "@/modules/runs/logic";
import { getOpenRuns } from "@/modules/runs/queries";
import { getCurrentMarket } from "@/modules/markets/queries";
import { getShopContext } from "@/modules/shop/context";

export async function generateMetadata({
  params,
}: PageProps<"/mart/[department]">): Promise<Metadata> {
  const { department } = await params;
  return { title: department.charAt(0).toUpperCase() + department.slice(1) };
}

/** Small square picture: admin image, else an illustration, else a plain tile. */
function Thumb({
  imageUrl,
  illustration,
  className,
}: {
  imageUrl: string | null;
  illustration: string | null;
  className: string;
}) {
  if (imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={imageUrl} alt="" aria-hidden="true" className={`${className} object-contain`} />
    );
  }
  return (
    <span aria-hidden="true" className={`${className} grid place-items-center leading-none`}>
      {illustration ?? <span className="size-full rounded-lg bg-surface" />}
    </span>
  );
}

export default async function DepartmentPage({
  params,
  searchParams,
}: PageProps<"/mart/[department]">) {
  const [{ department: slug }, sp] = await Promise.all([params, searchParams]);
  const market = await getCurrentMarket();
  if (!market) notFound();

  // Round 1: the shopper (profile, cart, saved) and the department data, all at once.
  const shopP = getShopContext();
  const [departments, ad, dropPoints] = await Promise.all([
    getDepartments(market.id),
    getLiveAd(market.id, "mart"),
    getDropPoints(market.id),
  ]);
  const department = departments.find((d) => d.slug === slug);
  if (!department) notFound();
  const dropPoint = await getSelectedDropPoint(dropPoints);

  const cat = typeof sp.cat === "string" ? sp.cat : "popular";
  const query = typeof sp.q === "string" ? sp.q.trim().slice(0, 60) : "";
  const sort = parseSort(sp.sort);
  const seller = department.seller;

  // Round 2: the shop's items and deliveries (the shopper data from round 1 is usually ready).
  const [{ cart, saved }, [categories, products, runs]] = await Promise.all([
    shopP,
    seller
      ? Promise.all([
          getSellerCategories(seller.id),
          getSellerProducts(seller.id),
          getOpenRuns(market.id, [seller.id]),
        ])
      : Promise.resolve([[], [], []] as [
          Awaited<ReturnType<typeof getSellerCategories>>,
          Awaited<ReturnType<typeof getSellerProducts>>,
          Awaited<ReturnType<typeof getOpenRuns>>,
        ]),
  ]);
  // Up to four deliveries to the shopper's pickup point; the first one is the next delivery.
  const slots = deliverySlots(runs, dropPoint?.id ?? null, new Date(), market.timezone);

  const activeCategory = categories.find((c) => c.slug === cat);
  let visible = products;
  if (query) {
    const q = query.toLowerCase();
    visible = visible.filter((p) => p.name.toLowerCase().includes(q));
  } else if (activeCategory) {
    visible = visible.filter((p) => p.categoryId === activeCategory.id);
  } else if (cat !== "all") {
    visible = visible.filter((p) => p.isPopular);
  }
  visible = sortProducts(visible, sort);

  const railHref = (c: string) =>
    `/mart/${slug}?cat=${c}${sort !== "relevance" ? `&sort=${sort}` : ""}`;
  const heading = query
    ? `Results for “${query}”`
    : (activeCategory?.name ?? (cat === "all" ? "All items" : "Popular picks"));

  // Category pictures: the admin's picture, else the first item's illustration.
  const firstIllustration = new Map<string, string | null>();
  for (const p of products) {
    if (p.categoryId && !firstIllustration.has(p.categoryId)) {
      firstIllustration.set(p.categoryId, p.illustration);
    }
  }

  const railItems = [
    { slug: "popular", name: "Popular", icon: <span aria-hidden="true">🔥</span> },
    { slug: "all", name: "All items", icon: <GridIcon className="size-7 text-muted lg:size-8" /> },
    ...categories.map((c) => ({
      slug: c.slug,
      name: c.name,
      icon: (
        <Thumb
          imageUrl={c.imageUrl}
          illustration={firstIllustration.get(c.id) ?? null}
          className="size-9 text-[26px] lg:size-10 lg:text-[28px]"
        />
      ),
    })),
  ];

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Departments: each selects one seller (brief §04) */}
      <nav aria-label="Departments" className="-mt-1 border-b border-line">
        <ul className="grid grid-cols-4 md:flex md:justify-center md:gap-2 lg:gap-10 xl:gap-20">
          {departments.map((d) => {
            const active = d.slug === slug;
            return (
              <li key={d.id}>
                <Link
                  href={`/mart/${d.slug}`}
                  aria-current={active ? "page" : undefined}
                  className={
                    "-mb-px flex min-h-16 flex-col items-center justify-center gap-1 border-b-[3px] px-1 pb-2 pt-1 text-xs font-semibold md:min-h-[72px] md:flex-row md:gap-3 md:px-5 md:text-lg " +
                    (active
                      ? "border-action text-action"
                      : "border-transparent text-foreground hover:text-action")
                  }
                >
                  <Thumb
                    imageUrl={d.imageUrl}
                    illustration={d.illustration}
                    className="size-8 text-[26px] md:size-11 md:text-[32px]"
                  />
                  {d.name}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {!seller ? (
        <EmptyState title={`${department.name} is not open yet`}>
          A shop for this department is being set up.
        </EmptyState>
      ) : (
        <div className="flex gap-6">
          <div className="min-w-0 flex-1 space-y-4 md:space-y-6">
            {slots[0] ? (
              <MinimumCard sellerName={seller.name} isOpen={seller.isOpen} slot={slots[0]} />
            ) : null}

            {/*
              Phones: category rail | items, then the delivery times card across the width.
              Laptops: categories card with the delivery times card under it | items.
            */}
            <div className="grid grid-cols-[72px_minmax(0,1fr)] gap-x-2 gap-y-4 md:gap-x-6 md:gap-y-6 lg:grid-cols-[230px_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
              {/* Categories: rail on phones, card on laptops */}
              <nav
                aria-label="Categories"
                className="col-start-1 row-start-1 lg:self-start lg:rounded-2xl lg:border lg:border-line lg:p-3"
              >
                <h2 className="hidden px-3 pb-3 pt-2 text-lg font-bold lg:block">Categories</h2>
                <ul className="sticky top-32 space-y-1 lg:static lg:space-y-1.5">
                  {railItems.map((c) => {
                    const active =
                      !query &&
                      (c.slug === cat ||
                        (c.slug === "popular" && !activeCategory && cat !== "all"));
                    return (
                      <li key={c.slug}>
                        <Link
                          href={railHref(c.slug)}
                          aria-current={active ? "true" : undefined}
                          className={
                            "relative flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-center text-[11px] leading-tight lg:min-h-14 lg:flex-row lg:justify-start lg:gap-4 lg:px-3 lg:text-left lg:text-base " +
                            (active
                              ? "bg-rail-active font-bold text-action before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-full before:bg-action"
                              : "text-[#3f4a3f] hover:bg-surface")
                          }
                        >
                          <span className="grid size-9 place-items-center text-[26px] lg:size-10 lg:text-[28px]">
                            {c.icon}
                          </span>
                          {c.name}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </nav>

              <section
                aria-labelledby="grid-heading"
                className="col-start-2 row-start-1 min-w-0 space-y-3 md:space-y-5 lg:row-span-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h1 id="grid-heading" className="text-lg font-bold md:text-[28px]">
                    {heading}
                  </h1>
                  <SortSelect
                    value={sort}
                    options={SORT_KEYS.map((k) => ({ value: k, label: SORT_LABELS[k] }))}
                  />
                </div>

                {visible.length === 0 ? (
                  <EmptyState title="No items here">
                    {query ? "Try a different search." : "Nothing in this section right now."}
                  </EmptyState>
                ) : (
                  <ul className="grid grid-cols-2 gap-2.5 md:grid-cols-[repeat(auto-fill,minmax(220px,1fr))] md:gap-5">
                    {visible.map((p) => (
                      <li key={p.id}>
                        <ProductCard
                          product={p}
                          saved={saved.has(p.id)}
                          cartItemId={cart.simpleQuantities[p.id]?.itemId ?? null}
                          quantity={cart.simpleQuantities[p.id]?.quantity ?? 0}
                          customiseHref={null}
                          shopOpen={seller?.isOpen ?? false}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <DeliveryTimesCard
                sellerName={seller.name}
                isOpen={seller.isOpen}
                dropPointName={dropPoint?.name ?? null}
                imageUrl={seller.imageUrl}
                slots={slots}
                className="col-span-2 row-start-2 lg:col-span-1 lg:col-start-1"
              />
            </div>
          </div>

          {ad ? <SponsoredAd ad={ad} /> : null}
        </div>
      )}
    </div>
  );
}
