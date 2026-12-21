"use client";

import { usePathname, useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { toggleSavedAction } from "@/modules/cart/actions";
import { loginPathFor } from "@/lib/redirects";

export function SaveButton({
  productId,
  productName,
  saved,
}: {
  productId: string;
  productName: string;
  saved: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [, start] = useTransition();
  const [optimistic, setOptimistic] = useOptimistic(saved);

  return (
    <button
      type="button"
      aria-pressed={optimistic}
      aria-label={optimistic ? `Remove ${productName} from saved` : `Save ${productName}`}
      onClick={() =>
        start(async () => {
          setOptimistic(!optimistic);
          const r = await toggleSavedAction(productId, !optimistic);
          if (r.status === "signed_out") router.push(loginPathFor(pathname));
        })
      }
      className="grid size-9 place-items-center rounded-full bg-white/90 text-lg shadow-sm ring-1 ring-black/5"
    >
      <span aria-hidden="true" className={optimistic ? "text-danger" : "text-muted"}>
        {optimistic ? "♥" : "♡"}
      </span>
    </button>
  );
}
