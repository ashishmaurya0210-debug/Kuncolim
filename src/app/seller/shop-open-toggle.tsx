"use client";

import { useState, useTransition } from "react";
import { setShopOpenAction } from "@/modules/seller/actions";

/**
 * Whether students can add this shop's items to their cart (R3.4, D40). The switch changes only
 * after the server has saved it; a failure says so and offers a retry.
 */
export function ShopOpenToggle({ open }: { open: boolean }) {
  const [value, setValue] = useState(open);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function toggle() {
    const next = !value;
    setError(null);
    start(async () => {
      const r = await setShopOpenAction(next);
      if (r.ok) setValue(next);
      else setError(r.message);
    });
  }

  return (
    <div className="space-y-1 sm:text-right">
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label="Taking orders"
        aria-describedby="taking-orders-hint"
        disabled={pending}
        onClick={toggle}
        className={
          "flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold disabled:opacity-70 " +
          (value ? "bg-action-soft text-success" : "bg-red-50 text-danger")
        }
      >
        <span
          aria-hidden="true"
          className={"size-2.5 rounded-full " + (value ? "bg-success" : "bg-danger")}
        />
        Taking orders: {pending ? "saving…" : value ? "On" : "Off"}
      </button>
      <p id="taking-orders-hint" className="text-xs text-muted">
        {value
          ? "Students can add your items to their cart."
          : "Off: students can’t add your items to their cart."}
      </p>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}{" "}
          <button type="button" onClick={toggle} className="font-semibold underline">
            Try again
          </button>
        </p>
      ) : null}
    </div>
  );
}
