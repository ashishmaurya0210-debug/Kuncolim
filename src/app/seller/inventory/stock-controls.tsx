"use client";

import { useOptimistic, useState, useTransition } from "react";
import {
  type AvailabilityPreview,
  setAvailabilityAction,
  setOnHandAction,
} from "@/modules/seller/actions";

/**
 * One tap: In stock ⇄ Out of stock (target: under 5 seconds on a cheap phone). If open
 * orders include the item, switching off first shows which ones change (R7.4).
 */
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
  const [preview, setPreview] = useState<AvailabilityPreview | null>(null);

  function apply(next: boolean, confirm: boolean) {
    start(async () => {
      setError(null);
      setValue(next);
      const r = await setAvailabilityAction(productId, next, confirm);
      if (r.ok) setPreview(null);
      else if (r.preview) setPreview(r.preview);
      else setError(r.message ?? "Could not update.");
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={`${name}: ${value ? "in stock" : "out of stock"}`}
        disabled={pending}
        onClick={() => apply(!value, false)}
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
      {preview ? (
        <div
          role="alertdialog"
          aria-label={`Mark ${name} out of stock`}
          className="w-72 space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-left text-sm"
        >
          {preview.affected.length ? (
            <>
              <p>
                {preview.affected.length} open order{preview.affected.length === 1 ? "" : "s"}{" "}
                include {name}. It will be removed from{" "}
                {preview.affected.length === 1 ? "it" : "them"} at a revised price
                {preview.cancelCount
                  ? `; ${preview.cancelCount} left empty will be cancelled (not counted against the student)`
                  : ""}
                .
              </p>
              <p className="text-muted">{preview.affected.map((a) => a.code).join(", ")}</p>
            </>
          ) : null}
          {preview.protectedCount ? (
            <p>
              {preview.protectedCount} accepted order{preview.protectedCount === 1 ? "" : "s"} keep{" "}
              {name}. If you can&rsquo;t supply {preview.protectedCount === 1 ? "it" : "them"},
              report it from the order.
            </p>
          ) : null}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => apply(false, true)}
              className="min-h-10 rounded-lg bg-danger px-3 font-semibold text-white disabled:opacity-60"
            >
              Mark out of stock
            </button>
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="min-h-10 rounded-lg border border-line bg-white px-3 font-semibold"
            >
              Keep in stock
            </button>
          </div>
        </div>
      ) : null}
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
