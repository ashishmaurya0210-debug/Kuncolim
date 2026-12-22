"use client";

import { usePathname, useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { HeartIcon } from "@/components/icons";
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
      className="grid size-10 place-items-center rounded-full hover:bg-surface"
    >
      <HeartIcon
        filled={optimistic}
        className={"size-6 " + (optimistic ? "text-[#e5243f]" : "text-[#7a7f7a]")}
      />
    </button>
  );
}
