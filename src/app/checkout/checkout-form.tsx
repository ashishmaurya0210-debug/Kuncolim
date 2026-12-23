"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FormMessage } from "@/components/form";
import { formatPaise } from "@/lib/money";
import { placeOrderAction } from "@/modules/orders/actions";

type Point = { id: string; name: string };

export type CheckoutSection = {
  seller: { id: string; name: string; illustration: string | null };
  lines: {
    id: string;
    name: string;
    detail: string;
    quantity: number;
    totalPaise: number;
    available: boolean;
  }[];
  subtotalPaise: number;
  slots: { id: string; label: string; progress: string; dropPoints: Point[] }[];
  defaultRunId: string | null;
  defaultDropPointId: string | null;
};

type Choice = {
  runId: string | null;
  dropPointId: string | null;
  fallback: "move" | "cancel" | null;
};

export function CheckoutForm({
  sections,
  foodShops,
  terms,
}: {
  sections: CheckoutSection[];
  foodShops: { name: string; subtotalLabel: string }[];
  terms: { lateWindowMinutes: number; mistakeMinutes: number };
}) {
  const router = useRouter();
  // One id per checkout attempt: a retry (double tap, flaky network) never makes a second order.
  const [requestId] = useState(() => crypto.randomUUID());
  const [choices, setChoices] = useState<Record<string, Choice>>(() =>
    Object.fromEntries(
      sections.map((s) => [
        s.seller.id,
        { runId: s.defaultRunId, dropPointId: s.defaultDropPointId, fallback: null },
      ]),
    ),
  );
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const netPaise = sections.reduce((sum, s) => sum + s.subtotalPaise, 0);
  const unavailable = sections.some((s) => s.lines.some((l) => !l.available));
  const noSlots = sections.filter((s) => s.slots.length === 0);
  const missingFallback = sections.filter((s) => !choices[s.seller.id]?.fallback);

  function update(sellerId: string, patch: Partial<Choice>) {
    setChoices((c) => ({ ...c, [sellerId]: { ...c[sellerId]!, ...patch } }));
  }

  function chooseSlot(section: CheckoutSection, runId: string) {
    const slot = section.slots.find((s) => s.id === runId);
    const current = choices[section.seller.id]?.dropPointId ?? null;
    const keep = slot?.dropPoints.some((p) => p.id === current);
    update(section.seller.id, {
      runId,
      dropPointId: keep ? current : (slot?.dropPoints[0]?.id ?? null),
    });
  }

  function submit() {
    setMessage(null);
    if (missingFallback.length) {
      setMessage(`Choose what happens if ${missingFallback[0]!.seller.name} cannot deliver.`);
      return;
    }
    startTransition(async () => {
      const result = await placeOrderAction({
        checkoutRequestId: requestId,
        expectedNetPaise: netPaise,
        sections: sections.map((s) => ({
          sellerId: s.seller.id,
          runId: choices[s.seller.id]!.runId,
          dropPointId: choices[s.seller.id]!.dropPointId,
          fallback: choices[s.seller.id]!.fallback,
        })),
      });
      // On success the action redirects to the order page.
      if (result?.status === "price_changed") {
        setMessage(
          `Prices changed while you were checking out. The new total is ${formatPaise(result.netPaise)}. Check the amounts below and place the order again.`,
        );
        router.refresh();
      } else if (result?.status === "error") {
        setMessage(result.message);
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-4">
      {sections.map((s) => {
        const choice = choices[s.seller.id]!;
        const slot = s.slots.find((x) => x.id === choice.runId) ?? null;
        const name = `${s.seller.id}`;
        return (
          <section
            key={s.seller.id}
            aria-labelledby={`co-${name}`}
            className="rounded-2xl border border-line bg-white"
          >
            <header className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 id={`co-${name}`} className="flex items-center gap-2 font-bold">
                <span aria-hidden="true">{s.seller.illustration}</span>
                {s.seller.name}
              </h2>
              <span className="text-sm text-muted">Mart · cash on delivery</span>
            </header>

            <ul className="divide-y divide-line px-4 text-sm">
              {s.lines.map((l) => (
                <li key={l.id} className="flex justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="font-semibold">
                      {l.quantity} × {l.name}
                    </span>
                    {l.detail ? <span className="block text-xs text-muted">{l.detail}</span> : null}
                    {!l.available ? (
                      <span className="block text-xs font-semibold text-danger">
                        Now out of stock — remove it from your cart
                      </span>
                    ) : null}
                  </span>
                  <span className="shrink-0 font-semibold">{formatPaise(l.totalPaise)}</span>
                </li>
              ))}
            </ul>

            <div className="space-y-4 border-t border-line px-4 py-4">
              {s.slots.length === 0 ? (
                <p className="rounded-xl bg-surface px-3 py-2 text-sm">
                  {s.seller.name} has no delivery slots open right now. Remove its items or try
                  again later.
                </p>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <label htmlFor={`slot-${name}`} className="block text-sm font-semibold">
                      Delivery slot
                    </label>
                    <select
                      id={`slot-${name}`}
                      value={choice.runId ?? ""}
                      onChange={(e) => chooseSlot(s, e.target.value)}
                      className="block min-h-12 w-full rounded-xl border border-line bg-white px-3 text-base"
                    >
                      {s.slots.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.label}
                        </option>
                      ))}
                    </select>
                    {slot ? (
                      <p className="text-xs text-muted">Campus orders: {slot.progress}</p>
                    ) : null}
                  </div>

                  <fieldset className="space-y-1.5">
                    <legend className="text-sm font-semibold">Pickup point</legend>
                    <div className="flex flex-wrap gap-2">
                      {(slot?.dropPoints ?? []).map((p) => (
                        <label
                          key={p.id}
                          className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-line px-3 text-sm has-[:checked]:border-action has-[:checked]:bg-action-soft"
                        >
                          <input
                            type="radio"
                            name={`point-${name}`}
                            value={p.id}
                            checked={choice.dropPointId === p.id}
                            onChange={() => update(s.seller.id, { dropPointId: p.id })}
                            className="accent-[var(--action)]"
                          />
                          {p.name}
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  <fieldset className="space-y-1.5">
                    <legend className="text-sm font-semibold">
                      If this delivery doesn&rsquo;t reach its minimum
                    </legend>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(
                        [
                          ["move", "Move my order once to the shop’s next delivery"],
                          ["cancel", "Cancel this part (not counted against me)"],
                        ] as const
                      ).map(([value, label]) => (
                        <label
                          key={value}
                          className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-line px-3 text-sm has-[:checked]:border-action has-[:checked]:bg-action-soft"
                        >
                          <input
                            type="radio"
                            name={`fallback-${name}`}
                            value={value}
                            checked={choice.fallback === value}
                            onChange={() => update(s.seller.id, { fallback: value })}
                            className="accent-[var(--action)]"
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </>
              )}
            </div>

            <dl className="space-y-1 border-t border-line px-4 py-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Items</dt>
                <dd>{formatPaise(s.subtotalPaise)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Pay now</dt>
                <dd>{formatPaise(0)}</dd>
              </div>
              <div className="flex justify-between font-bold">
                <dt>Due at pickup (cash)</dt>
                <dd>{formatPaise(s.subtotalPaise)}</dd>
              </div>
              <p className="pt-1 text-xs text-muted">
                Free to cancel until {terms.lateWindowMinutes} minutes before the order-by time, or{" "}
                {terms.mistakeMinutes} minutes after ordering if that is later. Until the order-by
                time you can still cancel, recorded as late. After it, use Can&rsquo;t collect: send
                a friend, reschedule once, or cancel.
              </p>
            </dl>
          </section>
        );
      })}

      {foodShops.length ? (
        <section className="rounded-2xl border border-dashed border-line bg-surface px-4 py-3 text-sm">
          <p className="font-semibold">
            Food from {foodShops.map((f) => f.name).join(", ")} ({foodShops[0]!.subtotalLabel})
          </p>
          <p className="text-muted">
            Food ordering opens with online payment — it stays in your cart.
          </p>
        </section>
      ) : null}

      {message ? <FormMessage status="error" message={message} /> : null}

      <div className="space-y-3 rounded-2xl bg-action-soft px-4 py-4">
        <div className="flex items-center justify-between">
          <span className="font-semibold">Due at pickup</span>
          <span className="text-lg font-bold">{formatPaise(netPaise)}</span>
        </div>
        <button
          type="button"
          onClick={submit}
          disabled={pending || unavailable || noSlots.length > 0}
          aria-disabled={pending || unavailable || noSlots.length > 0}
          className="flex min-h-12 w-full items-center justify-center rounded-xl bg-action px-5 text-base font-semibold text-action-foreground transition disabled:opacity-60"
        >
          {pending ? "Placing order…" : "Place order"}
        </button>
        {unavailable || noSlots.length ? (
          <p className="text-center text-sm">
            <Link href="/cart" className="font-semibold text-action underline">
              Back to cart
            </Link>{" "}
            to remove items that can&rsquo;t be ordered.
          </p>
        ) : null}
      </div>
    </div>
  );
}
