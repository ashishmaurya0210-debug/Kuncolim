"use client";

import { useOptimistic, useState, useTransition } from "react";
import { setAvailabilityAction, setOnHandAction } from "@/modules/seller/actions";

/** One tap: In stock ⇄ Out of stock (target: under 5 seconds on a cheap phone). */
export function AvailabilityToggle({
  productId,
  name,
  available,
}: {
  productId: string;
  name: string;
  available: boolean;
}) {
  const [pending, start] = useTransition();
  const [value, setValue] = useOptimistic(available);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={`${name}: ${value ? "in stock" : "out of stock"}`}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            setValue(!value);
            const r = await setAvailabilityAction(productId, !value);
            if (!r.ok) setError(r.message ?? "Could not update.");
          })
        }
        className={
          "flex min-h-11 min-w-36 items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold " +
          (value ? "bg-action-soft text-success" : "bg-red-50 text-danger")
        }
      >
        <span
          aria-hidden="true"
          className={"size-2.5 rounded-full " + (value ? "bg-success" : "bg-danger")}
        />
        {value ? "In stock" : "Out of stock"}
      </button>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function QuantityEditor({
  productId,
  name,
  onHand,
  minimum,
}: {
  productId: string;
  name: string;
  onHand: number;
  minimum: number;
}) {
  const [pending, start] = useTransition();
  const [value, setValue] = useState(String(onHand));
  const [message, setMessage] = useState<string | null>(null);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const n = Number(value);
        if (!Number.isInteger(n) || n < minimum) {
          setMessage(
            minimum > 0 ? `At least ${minimum} (already ordered)` : "Enter a whole number",
          );
          return;
        }
        start(async () => {
          const r = await setOnHandAction(productId, n);
          setMessage(r.ok ? "Saved" : (r.message ?? "Could not save"));
        });
      }}
      className="flex items-center gap-2"
    >
      <label className="text-xs text-muted" htmlFor={`qty-${productId}`}>
        In shop
      </label>
      <input
        id={`qty-${productId}`}
        inputMode="numeric"
        value={value}
        onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, 6))}
        aria-label={`Quantity of ${name} in shop`}
        className="min-h-11 w-20 rounded-lg border border-line px-2 text-center"
      />
      <button
        type="submit"
        disabled={pending}
        className="min-h-11 rounded-lg border border-line px-3 text-sm font-semibold"
      >
        {pending ? "…" : "Save"}
      </button>
      {message ? (
        <span role="status" className="text-xs text-muted">
          {message}
        </span>
      ) : null}
    </form>
  );
}
