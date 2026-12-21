import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { ProductCard } from "@/components/shop/product-card";
import { SortSelect } from "@/components/shop/sort-select";
import { MapPinIcon } from "@/components/icons";
import { formatDistance, parseSort, sortProducts } from "@/modules/catalogue/logic";
import {
  getDepartments,
  getSellerCategories,
  getSellerProducts,
} from "@/modules/catalogue/queries";
import { SORT_KEYS, SORT_LABELS } from "@/modules/catalogue/types";
import { getShopContext } from "@/modules/shop/context";

export async function generateMetadata({
  params,
}: PageProps<"/mart/[department]">): Promise<Metadata> {
  const { department } = await params;
  return { title: department.charAt(0).toUpperCase() + department.slice(1) };
}

const RAIL = "flex min-h-11 items-center rounded-lg px-2 text-sm leading-tight";

export default async function DepartmentPage({
  params,
  searchParams,
}: PageProps<"/mart/[department]">) {
  const [{ department: slug }, sp] = await Promise.all([params, searchParams]);
  const { market, cart, saved } = await getShopContext();
  if (!market) notFound();

  const departments = await getDepartments(market.id);
  const department = departments.find((d) => d.slug === slug);
  if (!department) notFound();

  const cat = typeof sp.cat === "string" ? sp.cat : "popular";
  const query = typeof sp.q === "string" ? sp.q.trim().slice(0, 60) : "";
  const sort = parseSort(sp.sort);
  const seller = department.seller;

  const [categories, products] = seller
    ? await Promise.all([getSellerCategories(seller.id), getSellerProducts(seller.id)])
    : [[], []];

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

  return (
    <div className="space-y-4">
      {/* Departments: each selects one seller (brief §04) */}
      <nav aria-label="Departments" className="-mx-4 overflow-x-auto px-4">
        <ul className="flex min-w-max gap-1 sm:grid sm:min-w-0 sm:grid-cols-4">
          {departments.map((d) => {
            const active = d.slug === slug;
            return (
              <li key={d.id}>
                <Link
                  href={`/mart/${d.slug}`}
                  aria-current={active ? "page" : undefined}
                  className={
                    "flex min-h-16 min-w-20 flex-col items-center justify-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold " +
                    (active
                      ? "bg-action-soft text-action ring-1 ring-action/30"
                      : "text-foreground hover:bg-surface")
                  }
                >
                  <span aria-hidden="true" className="text-2xl">
                    {d.illustration}
                  </span>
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
        <>
          <section
            aria-label={`${seller.name} details`}
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-action-soft px-4 py-3"
          >
            <div>
              <p className="font-bold text-action">{seller.name}</p>
              <p className="flex items-center gap-1 text-xs text-muted">
                <MapPinIcon className="size-3.5" />
                {[seller.locationLabel, formatDistance(seller.distanceM)]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            {!seller.isOpen ? (
              <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-danger">
                Closed today
              </span>
            ) : null}
          </section>

          <form action={`/mart/${slug}`} role="search" className="flex gap-2">
            <label htmlFor="mart-search" className="sr-only">
              Search {department.name}
            </label>
            <input
              id="mart-search"
              name="q"
              type="search"
              defaultValue={query}
              placeholder={`Search ${department.name.toLowerCase()}`}
              className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-white px-4"
            />
            {sort !== "relevance" ? <input type="hidden" name="sort" value={sort} /> : null}
            <button
              type="submit"
              className="min-h-11 rounded-xl bg-action px-4 font-semibold text-action-foreground"
            >
              Search
            </button>
          </form>

          <div className="flex gap-3">
            {/* Left filter rail: Popular, All items, then the seller's categories */}
            <nav aria-label="Filter products" className="w-20 shrink-0 sm:w-44">
              <ul className="sticky top-40 space-y-1">
                {[
                  { slug: "popular", name: "Popular" },
                  { slug: "all", name: "All items" },
                  ...categories,
                ].map((c) => {
                  const active =
                    !query &&
                    (c.slug === cat || (c.slug === "popular" && !activeCategory && cat !== "all"));
                  return (
                    <li key={c.slug}>
                      <Link
                        href={railHref(c.slug)}
                        aria-current={active ? "true" : undefined}
                        className={
                          RAIL +
                          (active
                            ? " border-l-4 border-action bg-action-soft font-bold text-action"
                            : " text-muted hover:bg-surface")
                        }
                      >
                        {c.name}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <section aria-labelledby="grid-heading" className="min-w-0 flex-1 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h1 id="grid-heading" className="text-lg font-bold">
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
                <ul className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-4">
                  {visible.map((p) => (
                    <li key={p.id}>
                      <ProductCard
                        product={p}
                        saved={saved.has(p.id)}
                        cartItemId={cart.simpleQuantities[p.id]?.itemId ?? null}
                        quantity={cart.simpleQuantities[p.id]?.quantity ?? 0}
                        customiseHref={null}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
