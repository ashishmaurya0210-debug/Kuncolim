"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { RestaurantConflictDialog } from "@/components/shop/conflict-dialog";
import { useCartAdd } from "@/components/shop/use-cart-add";
import { formatPaise } from "@/lib/money";
import { defaultSelection, unitPricePaise, validateSelection } from "@/modules/catalogue/logic";
import type { OptionGroup } from "@/modules/catalogue/types";

type Props = {
  productId: string;
  productName: string;
  basePaise: number;
  available: boolean;
  /** A closed restaurant takes no new items. */
  shopOpen: boolean;
  groups: OptionGroup[];
  returnHref: string;
};

export function DishForm({
  productId,
  productName,
  basePaise,
  available,
  shopOpen,
  groups,
  returnHref,
}: Props) {
  const router = useRouter();
  const cart = useCartAdd();
  const [selected, setSelected] = useState<string[]>(() => defaultSelection(groups));
  const [quantity, setQuantity] = useState(1);
  const [touched, setTouched] = useState(false);

  const unit = unitPricePaise(basePaise, groups, selected);
  const problem = validateSelection(groups, selected);

  function toggle(group: OptionGroup, valueId: string) {
    setSelected((prev) => {
      const inGroup = new Set(group.values.map((v) => v.id));
      if (group.maxSelect === 1) return [...prev.filter((id) => !inGroup.has(id)), valueId];
      if (prev.includes(valueId)) return prev.filter((id) => id !== valueId);
      const count = prev.filter((id) => inGroup.has(id)).length;
      return count >= group.maxSelect ? prev : [...prev, valueId];
    });
  }

  function submit() {
    setTouched(true);
    if (problem) return;
    cart.add({ productId, quantity, optionValueIds: selected }, () => router.push(returnHref));
  }

  return (
    <div className="space-y-4">
      {groups.map((g) => {
        const single = g.maxSelect === 1;
        return (
          <fieldset key={g.id} className="rounded-2xl border border-line bg-white p-4">
            <legend className="px-1 font-bold">
              {g.name}{" "}
              <span className="text-sm font-normal text-muted">
                {g.minSelect > 0
                  ? "Required"
                  : `Optional${g.maxSelect > 1 ? `, up to ${g.maxSelect}` : ""}`}
              </span>
            </legend>
            <ul className="mt-2 divide-y divide-line">
              {g.values.map((v) => {
                const checked = selected.includes(v.id);
                return (
                  <li key={v.id}>
                    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3">
                      <span className="flex items-center gap-3">
                        <input
                          type={single ? "radio" : "checkbox"}
                          name={g.id}
                          checked={checked}
                          onChange={() => toggle(g, v.id)}
                          className="size-5 accent-[var(--action)]"
                        />
                        {v.name}
                      </span>
                      <span className="text-sm text-muted">
                        {v.priceDeltaPaise > 0 ? `+${formatPaise(v.priceDeltaPaise)}` : ""}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        );
      })}

      {touched && problem ? (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      ) : null}
      {cart.error ? (
        <p role="alert" className="text-sm text-danger">
          {cart.error}
        </p>
      ) : null}

      <div className="sticky bottom-3 flex items-center gap-3 rounded-2xl border border-line bg-white p-3 shadow-lg">
        <div className="flex items-center overflow-hidden rounded-xl border border-line">
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            className="grid size-11 place-items-center text-lg font-bold"
            aria-label="One fewer"
          >
            −
          </button>
          <span
            className="min-w-8 text-center font-bold"
            aria-live="polite"
            aria-label={`Quantity ${quantity}`}
          >
            {quantity}
          </span>
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.min(20, q + 1))}
            className="grid size-11 place-items-center text-lg font-bold"
            aria-label="One more"
          >
            +
          </button>
        </div>
        <button
          type="button"
          onClick={submit}
          disabled={!shopOpen || !available || cart.pending}
          className="flex min-h-12 flex-1 items-center justify-between rounded-xl bg-action px-4 font-bold text-action-foreground disabled:opacity-60"
        >
          <span>
            {!shopOpen
              ? "Shop closed"
              : available
                ? cart.pending
                  ? "Adding…"
                  : "Add to cart"
                : "Out of stock"}
          </span>
          <span>{formatPaise(unit * quantity)}</span>
        </button>
      </div>

      {cart.conflict ? (
        <RestaurantConflictDialog
          open
          currentRestaurant={cart.conflict.currentRestaurant}
          newRestaurant={cart.conflict.newRestaurant}
          pending={cart.pending}
          onKeep={cart.keep}
          onReplace={() => cart.replace(() => router.push(returnHref))}
        />
      ) : null}
      <p className="sr-only" aria-live="polite">
        {productName}: {formatPaise(unit)} each
      </p>
    </div>
  );
}
