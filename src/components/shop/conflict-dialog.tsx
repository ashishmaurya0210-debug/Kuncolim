"use client";

import { useEffect, useRef } from "react";

type Props = {
  open: boolean;
  currentRestaurant: string;
  newRestaurant: string;
  pending: boolean;
  onKeep: () => void;
  onReplace: () => void;
};

/** Brief §05: one restaurant per cart. Keep changes nothing; Replace removes only the old food. */
export function RestaurantConflictDialog({
  open,
  currentRestaurant,
  newRestaurant,
  pending,
  onKeep,
  onReplace,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onKeep();
      }}
      aria-labelledby="conflict-title"
      className="m-auto w-[min(92vw,26rem)] rounded-2xl p-0 backdrop:bg-black/40"
    >
      <div className="space-y-4 p-5">
        <h2 id="conflict-title" className="text-lg font-bold">
          Replace food from {currentRestaurant}?
        </h2>
        <p className="text-muted">
          Your cart can hold food from one restaurant at a time. Replacing removes only the{" "}
          {currentRestaurant} items. Your Mart items stay in the cart.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onKeep}
            disabled={pending}
            className="min-h-12 rounded-xl border border-line font-semibold"
          >
            Keep {currentRestaurant}
          </button>
          <button
            type="button"
            onClick={onReplace}
            disabled={pending}
            className="min-h-12 rounded-xl bg-action font-semibold text-action-foreground disabled:opacity-60"
          >
            {pending ? "Replacing…" : `Add from ${newRestaurant}`}
          </button>
        </div>
      </div>
    </dialog>
  );
}
