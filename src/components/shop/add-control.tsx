"use client";

import Link from "next/link";
import { PlusIcon } from "@/components/icons";
import { useOptimistic, useTransition } from "react";
import { setCartQuantityAction } from "@/modules/cart/actions";
import { RestaurantConflictDialog } from "./conflict-dialog";
import { useCartAdd } from "./use-cart-add";

type Props = {
  productId: string;
  productName: string;
  available: boolean;
  /** Dishes with sizes/extras open their detail page instead of adding directly. */
  customiseHref: string | null;
  cartItemId: string | null;
  quantity: number;
  maxQuantity: number | null;
};

const ADD_BUTTON =
  "inline-flex min-h-10 items-center gap-1 rounded-lg border-[1.5px] border-action bg-white px-2.5 text-sm font-bold text-action hover:bg-action-soft disabled:opacity-60 md:min-h-11 md:gap-1.5 md:px-4 md:text-base";

export function AddControl({
  productId,
  productName,
  available,
  customiseHref,
  cartItemId,
  quantity,
  maxQuantity,
}: Props) {
  const cart = useCartAdd();
  const [stepPending, startStep] = useTransition();
  const [optimisticQty, setOptimisticQty] = useOptimistic(quantity);
  const limit = Math.min(20, maxQuantity ?? 20);

  if (!available) {
    return <span className="text-sm font-semibold text-muted">Out of stock</span>;
  }

  if (customiseHref) {
    return (
      <Link
        href={customiseHref}
        className={ADD_BUTTON}
        aria-label={`Customise and add ${productName}`}
      >
        Add
        <PlusIcon className="size-4" />
      </Link>
    );
  }

  function step(next: number) {
    if (!cartItemId) return;
    startStep(async () => {
      setOptimisticQty(next);
      await setCartQuantityAction(cartItemId, next);
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      {optimisticQty > 0 && cartItemId ? (
        <div
          className="flex min-h-10 items-center overflow-hidden rounded-lg bg-action text-action-foreground md:min-h-11"
          aria-busy={stepPending}
        >
          <button
            type="button"
            onClick={() => step(optimisticQty - 1)}
            className="grid size-10 place-items-center text-lg font-bold"
            aria-label={`Remove one ${productName}`}
          >
            −
          </button>
          <span className="min-w-6 text-center text-sm font-bold" aria-live="polite">
            {optimisticQty}
          </span>
          <button
            type="button"
            onClick={() => step(optimisticQty + 1)}
            disabled={optimisticQty >= limit}
            className="grid size-10 place-items-center text-lg font-bold disabled:opacity-50"
            aria-label={`Add one more ${productName}`}
          >
            +
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => cart.add({ productId })}
          disabled={cart.pending}
          className={ADD_BUTTON}
          aria-label={`Add ${productName} to cart`}
        >
          {cart.pending ? (
            "Adding…"
          ) : (
            <>
              Add
              <PlusIcon className="size-4" />
            </>
          )}
        </button>
      )}
      {cart.error ? (
        <p role="alert" className="max-w-40 text-right text-xs text-danger">
          {cart.error}
        </p>
      ) : null}
      {cart.conflict ? (
        <RestaurantConflictDialog
          open
          currentRestaurant={cart.conflict.currentRestaurant}
          newRestaurant={cart.conflict.newRestaurant}
          pending={cart.pending}
          onKeep={cart.keep}
          onReplace={() => cart.replace()}
        />
      ) : null}
    </div>
  );
}
