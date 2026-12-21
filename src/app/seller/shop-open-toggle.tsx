"use client";

import { useOptimistic, useTransition } from "react";
import { setShopOpenAction } from "@/modules/seller/actions";

export function ShopOpenToggle({ open }: { open: boolean }) {
  const [, start] = useTransition();
  const [value, setValue] = useOptimistic(open);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      onClick={() =>
        start(async () => {
          setValue(!value);
          await setShopOpenAction(!value);
        })
      }
      className={
        "flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold " +
        (value ? "bg-action-soft text-success" : "bg-red-50 text-danger")
      }
    >
      <span
        aria-hidden="true"
        className={"size-2.5 rounded-full " + (value ? "bg-success" : "bg-danger")}
      />
      {value ? "Shop open" : "Shop closed"}
    </button>
  );
}
