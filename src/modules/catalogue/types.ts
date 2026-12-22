export type Department = {
  id: string;
  name: string;
  slug: string;
  illustration: string | null;
  imageUrl: string | null;
  seller: SellerSummary | null;
};

export type SellerSummary = {
  id: string;
  kind: "mart" | "restaurant";
  name: string;
  slug: string;
  description: string | null;
  locationLabel: string | null;
  distanceM: number | null;
  rating: number | null;
  illustration: string | null;
  imageUrl: string | null;
  isOpen: boolean;
};

export type Category = { id: string; name: string; slug: string; imageUrl: string | null };

export type MenuTag = {
  id: string;
  name: string;
  slug: string;
  illustration: string | null;
  imageUrl: string | null;
};

export type Product = {
  id: string;
  sellerId: string;
  categoryId: string | null;
  name: string;
  description: string | null;
  packSize: string | null;
  pricePaise: number;
  diet: "veg" | "non_veg" | "egg" | null;
  illustration: string | null;
  imageUrl: string | null;
  isPopular: boolean;
  available: boolean;
  /** Free units for tracked stock; null when the seller does not count stock. */
  freeQty: number | null;
  hasOptions: boolean;
  tagSlugs: string[];
};

export type OptionValue = { id: string; name: string; priceDeltaPaise: number; isDefault: boolean };
export type OptionGroup = {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  values: OptionValue[];
};

export type SortKey = "relevance" | "price-asc" | "price-desc" | "name";
export const SORT_KEYS: SortKey[] = ["relevance", "price-asc", "price-desc", "name"];
export const SORT_LABELS: Record<SortKey, string> = {
  relevance: "Popular first",
  "price-asc": "Price: low to high",
  "price-desc": "Price: high to low",
  name: "Name A–Z",
};

export type RestaurantSort = "rating" | "distance";
