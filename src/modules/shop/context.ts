import "server-only";
import { getViewer, hasRole } from "@/modules/auth/session";
import { getCart } from "@/modules/cart/queries";
import { getSavedProductIds } from "@/modules/catalogue/queries";
import { getCurrentMarket } from "@/modules/markets/queries";

/** Everything a shopping page needs about the market and the current shopper. */
export async function getShopContext() {
  const [market, viewer] = await Promise.all([getCurrentMarket(), getViewer()]);
  const isStudent = hasRole(viewer, "student");
  const [cart, saved] = await Promise.all([
    getCart(isStudent ? (viewer?.id ?? null) : null),
    isStudent && viewer ? getSavedProductIds(viewer.id) : Promise.resolve(new Set<string>()),
  ]);
  return { market, viewer, isStudent, cart, saved };
}
