"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Money, coupons and audit arrive in later phases.
const items = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/exceptions", label: "Exceptions" },
  { href: "/admin/sellers", label: "Sellers" },
  { href: "/admin/schedules", label: "Schedules" },
  { href: "/admin/pickup-points", label: "Pickup points" },
  { href: "/admin/students", label: "Student records" },
  { href: "/admin/metrics", label: "Pilot numbers" },
  { href: "/admin/settings", label: "Settings" },
  { href: "/admin/ads", label: "Ads" },
];

/** Side menu on laptops, horizontal tabs on phones. */
export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Admin sections" className="md:w-52 md:shrink-0">
      <ul className="flex gap-2 overflow-x-auto md:sticky md:top-20 md:flex-col">
        {items.map((i) => {
          const active = i.href === "/admin" ? pathname === i.href : pathname.startsWith(i.href);
          return (
            <li key={i.href}>
              <Link
                href={i.href}
                aria-current={active ? "page" : undefined}
                className={
                  "flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-xl px-4 text-sm font-semibold " +
                  (active ? "bg-[#172918] text-white" : "border border-line bg-white")
                }
              >
                {i.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
