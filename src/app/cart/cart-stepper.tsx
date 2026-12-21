"use client";

import { useOptimistic, useTransition } from "react";
import { setCartQuantityAction } from "@/modules/cart/actions";

export function CartStepper({
  itemId,
  quantity,
  name,
}: {
  itemId: string;
  quantity: number;
  name: string;
}) {
  const [pending, start] = useTransition();
  const [qty, setQty] = useOptimistic(quantity);

  function set(next: number) {
    start(async () => {
      setQty(next);
      await setCartQuantityAction(itemId, next);
    });
  }

  return (
    <div className="flex items-center gap-1" aria-busy={pending}>
      <div className="flex min-h-10 items-center overflow-hidden rounded-lg bg-action text-action-foreground">
        <button
          type="button"
          onClick={() => set(qty - 1)}
          className="grid size-10 place-items-center font-bold"
          aria-label={`Remove one ${name}`}
        >
          −
        </button>
        <span className="min-w-6 text-center text-sm font-bold">{qty}</span>
        <button
          type="button"
          onClick={() => set(qty + 1)}
          disabled={qty >= 20}
          className="grid size-10 place-items-center font-bold disabled:opacity-50"
          aria-label={`Add one more ${name}`}
        >
          +
        </button>
      </div>
      <button
        type="button"
        onClick={() => set(0)}
        className="min-h-10 px-2 text-xs font-semibold text-muted underline"
        aria-label={`Remove ${name}`}
      >
        Remove
      </button>
    </div>
  );
}
