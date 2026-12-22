/** The two shopping modes (brief §03). They share one cart. */
export type ShopMode = "mart" | "food";

export const MODE_PATHS: Record<ShopMode, string> = {
  mart: "/mart",
  food: "/food",
};

export const MODE_LABELS: Record<ShopMode, string> = {
  mart: "Mart",
  food: "Food Court",
};

/** Food Court routes live under /food; everything else uses the Mart theme. */
export function modeFromPath(pathname: string): ShopMode {
  return pathname === "/food" || pathname.startsWith("/food/") ? "food" : "mart";
}

/** Request header the proxy sets so the root layout themes the first paint (no colour flash). */
export const MODE_HEADER = "x-kuncolim-mode";
