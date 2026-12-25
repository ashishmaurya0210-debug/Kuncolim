"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Tabs. The items tab is "Stock" for Mart shops and "Menu" for restaurants. */
export function SellerNav({ stockLabel }: { stockLabel: string }) {
  const pathname = usePathname();
  const items = [
    { href: "/seller/orders", label: "Orders" },
    { href: "/seller/pickup", label: "Pickup" },
    { href: "/seller/schedule", label: "Schedule" },
    { href: "/seller/inventory", label: stockLabel },
  ];
  return (
    <nav aria-label="Seller sections" className="flex gap-2 overflow-x-auto">
      {items.map((i) => {
        const active = pathname === i.href || pathname.startsWith(`${i.href}/`);
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active ? "page" : undefined}
            className={
              "flex min-h-11 shrink-0 items-center rounded-xl px-4 text-sm font-semibold " +
              (active ? "bg-[#172918] text-white" : "border border-line bg-white")
            }
          >
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
