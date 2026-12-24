"use client";

import { useOptimistic, useState, useTransition } from "react";
import { setCartQuantityAction } from "@/modules/cart/actions";

export function CartStepper({
  itemId,
  quantity,
  name,
  canAdd,
}: {
  itemId: string;
  quantity: number;
  name: string;
  /** False when the shop is closed: the quantity can only go down. */
  canAdd: boolean;
}) {
  const [pending, start] = useTransition();
  const [qty, setQty] = useOptimistic(quantity);
  const [error, setError] = useState<string | null>(null);

  function set(next: number) {
    start(async () => {
      setQty(next);
      const r = await setCartQuantityAction(itemId, next);
      setError(r.status === "error" ? r.message : null);
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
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
            disabled={!canAdd || qty >= 20}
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
      {error ? (
        <p role="alert" className="max-w-48 text-right text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
