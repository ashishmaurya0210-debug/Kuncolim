"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { workspaceFromPath } from "@/lib/workspace";

/** Phones: keep View cart within reach at the bottom when the cart has items (brief §03). */
export function ViewCartBar({ count, totalLabel }: { count: number; totalLabel: string }) {
  const pathname = usePathname();
  if (
    count === 0 ||
    pathname.startsWith("/cart") ||
    pathname.startsWith("/checkout") ||
    pathname.startsWith("/orders") ||
    workspaceFromPath(pathname)
  )
    return null;
  if (/^\/food\/[^/]+\/[^/]+/.test(pathname)) return null; // dish page has its own add bar

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 p-3 md:hidden">
      <Link
        href="/cart"
        className="flex min-h-14 items-center justify-between rounded-2xl bg-action px-5 font-bold text-action-foreground shadow-xl"
      >
        <span>
          {count} {count === 1 ? "item" : "items"} · {totalLabel}
        </span>
        <span>View cart →</span>
      </Link>
    </div>
  );
}
