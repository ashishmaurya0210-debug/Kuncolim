"use client";

import { useState, useSyncExternalStore } from "react";

const KEY = "kuncolim.seller.howItWorks.hidden";

function readHidden(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

/** Three steps for a new seller. Shown until "Got it"; then a small link brings it back. */
export function HowItWorks() {
  // Server render: folded (no flash for returning sellers); first-time sellers see it open.
  const stored = useSyncExternalStore(subscribe, readHidden, () => true);
  const [override, setOverride] = useState<boolean | null>(null);
  const hidden = override ?? stored;

  if (hidden) {
    return (
      <button
        type="button"
        onClick={() => setOverride(false)}
        aria-expanded="false"
        className="text-sm font-semibold text-action underline underline-offset-4"
      >
        How Kuncolim works for your shop
      </button>
    );
  }
  return (
    <section
      aria-labelledby="how-it-works"
      className="space-y-2 rounded-2xl border border-line bg-white p-4 text-sm"
    >
      <h2 id="how-it-works" className="font-bold">
        How Kuncolim works for your shop
      </h2>
      <ol className="list-decimal space-y-1 pl-5">
        <li>
          Students order until each delivery&rsquo;s order-by time. New orders appear at the top.
        </li>
        <li>
          After the order-by time, decide: <strong>Confirm and pack</strong>, or — below your
          minimum — <strong>Deliver anyway</strong> or <strong>Move</strong>.
        </li>
        <li>
          Pack one bag per order. At the pickup point, check each student&rsquo;s order code and
          PIN, then collect the cash shown.
        </li>
      </ol>
      <button
        type="button"
        onClick={() => {
          setOverride(true);
          try {
            window.localStorage.setItem(KEY, "1");
          } catch {
            // Private browsing: it stays hidden for this visit only.
          }
        }}
        className="min-h-10 rounded-lg border border-line px-3 font-semibold"
      >
        Got it
      </button>
    </section>
  );
}
