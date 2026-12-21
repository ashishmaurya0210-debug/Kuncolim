import type { OptionGroup, Product, RestaurantSort, SellerSummary, SortKey } from "./types";

/** Unit price of a dish with the chosen sizes/extras (paise). */
export function unitPricePaise(
  basePaise: number,
  groups: OptionGroup[],
  selectedIds: string[],
): number {
  const selected = new Set(selectedIds);
  let total = basePaise;
  for (const g of groups)
    for (const v of g.values) if (selected.has(v.id)) total += v.priceDeltaPaise;
  return total;
}

/** Returns an error message per group that does not meet its min/max, or null when valid. */
export function validateSelection(groups: OptionGroup[], selectedIds: string[]): string | null {
  const selected = new Set(selectedIds);
  for (const g of groups) {
    const n = g.values.filter((v) => selected.has(v.id)).length;
    if (n < g.minSelect)
      return g.minSelect === 1
        ? `Choose a ${g.name.toLowerCase()}.`
        : `Choose at least ${g.minSelect} for ${g.name}.`;
    if (n > g.maxSelect) return `Choose at most ${g.maxSelect} for ${g.name}.`;
  }
  return null;
}

export function defaultSelection(groups: OptionGroup[]): string[] {
  return groups.flatMap((g) => g.values.filter((v) => v.isDefault).map((v) => v.id));
}

export function sortProducts(products: Product[], sort: SortKey): Product[] {
  const list = [...products];
  switch (sort) {
    case "price-asc":
      return list.sort((a, b) => a.pricePaise - b.pricePaise || a.name.localeCompare(b.name));
    case "price-desc":
      return list.sort((a, b) => b.pricePaise - a.pricePaise || a.name.localeCompare(b.name));
    case "name":
      return list.sort((a, b) => a.name.localeCompare(b.name));
    default:
      // Popular first, then the seller's own order (already applied by the query).
      return list.sort((a, b) => Number(b.isPopular) - Number(a.isPopular));
  }
}

export function sortRestaurants(list: SellerSummary[], sort: RestaurantSort): SellerSummary[] {
  const copy = [...list];
  if (sort === "distance") {
    return copy.sort((a, b) => (a.distanceM ?? Infinity) - (b.distanceM ?? Infinity));
  }
  return copy.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || a.name.localeCompare(b.name));
}

/** "1.1 km" / "900 m" */
export function formatDistance(m: number | null): string | null {
  if (m == null) return null;
  return m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`;
}

export function parseSort(value: unknown): SortKey {
  return value === "price-asc" || value === "price-desc" || value === "name" ? value : "relevance";
}
