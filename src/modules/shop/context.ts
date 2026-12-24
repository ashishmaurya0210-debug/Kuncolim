import "server-only";
import { cache } from "react";
import { getSessionUserId, getViewer, hasRole } from "@/modules/auth/session";
import { EMPTY_CART, getCart } from "@/modules/cart/queries";
import { getSavedProductIds } from "@/modules/catalogue/queries";
import { getCurrentMarket } from "@/modules/markets/queries";

/**
 * Everything a shopping page needs about the market and the current shopper, once per request.
 * The cart and saved items are read by the signed-in user's id at the same time as the profile
 * (one round trip); only students get them back.
 */
export const getShopContext = cache(async () => {
  const userId = await getSessionUserId();
  const [market, viewer, cart, saved] = await Promise.all([
    getCurrentMarket(),
    getViewer(),
    getCart(userId),
    userId ? getSavedProductIds(userId) : Promise.resolve(new Set<string>()),
  ]);
  const isStudent = hasRole(viewer, "student");
  return {
    market,
    viewer,
    isStudent,
    cart: isStudent ? cart : EMPTY_CART,
    saved: isStudent ? saved : new Set<string>(),
  };
});
