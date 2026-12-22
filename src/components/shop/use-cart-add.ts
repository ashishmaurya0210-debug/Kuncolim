"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addToCartAction } from "@/modules/cart/actions";
import { loginPathFor } from "@/lib/redirects";

type Conflict = { currentRestaurant: string; newRestaurant: string } | null;

/** Shared add-to-cart flow: sign-in redirect, restaurant conflict, errors. */
export function useCartAdd() {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<Conflict>(null);
  const [lastRequest, setLastRequest] = useState<Parameters<typeof addToCartAction>[0] | null>(
    null,
  );

  function add(request: Parameters<typeof addToCartAction>[0], onAdded?: () => void) {
    setError(null);
    setLastRequest(request);
    startTransition(async () => {
      const result = await addToCartAction(request);
      if (result.status === "signed_out") {
        router.push(loginPathFor(pathname + window.location.search));
      } else if (result.status === "restaurant_conflict") {
        setConflict({
          currentRestaurant: result.currentRestaurant,
          newRestaurant: result.newRestaurant,
        });
      } else if (result.status === "error") {
        setError(result.message);
      } else {
        setConflict(null);
        onAdded?.();
      }
    });
  }

  return {
    pending,
    error,
    conflict,
    add,
    keep: () => setConflict(null),
    replace: (onAdded?: () => void) => {
      if (lastRequest) add({ ...lastRequest, replaceRestaurant: true }, onAdded);
    },
  };
}
