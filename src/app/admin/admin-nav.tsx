"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Tab = { href: string; label: string };

/** Five groups; each group's pages appear as tabs at the top of its pages. */
const GROUPS: { tab: Tab; pages: Tab[] }[] = [
  {
    tab: { href: "/admin", label: "Today" },
    pages: [
      { href: "/admin", label: "Today" },
      { href: "/admin/exceptions", label: "Needs action" },
    ],
  },
  {
    tab: { href: "/admin/sellers", label: "Shops" },
    pages: [
      { href: "/admin/sellers", label: "Shops and owners" },
      { href: "/admin/schedules", label: "Delivery schedules" },
      { href: "/admin/pickup-points", label: "Pickup points" },
    ],
  },
  {
    tab: { href: "/admin/students", label: "Students" },
    pages: [
      { href: "/admin/students", label: "Student records" },
      { href: "/admin/metrics", label: "Pilot numbers" },
    ],
  },
  { tab: { href: "/admin/ads", label: "Ads" }, pages: [] },
  { tab: { href: "/admin/settings", label: "Settings" }, pages: [] },
];

const isOn = (pathname: string, href: string) =>
  href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);

function groupOf(pathname: string) {
  return GROUPS.find((g) =>
    (g.pages.length ? g.pages : [g.tab]).some((p) => isOn(pathname, p.href)),
  );
}

const pill = (active: boolean) =>
  "flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-xl px-4 text-sm font-semibold " +
  (active ? "bg-[#172918] text-white" : "border border-line bg-white");

/** Side menu on laptops, a row of tabs on phones. */
export function AdminNav() {
  const pathname = usePathname();
  const current = groupOf(pathname);
  return (
    <nav aria-label="Admin sections" className="md:w-52 md:shrink-0">
      <ul className="flex gap-2 overflow-x-auto md:sticky md:top-20 md:flex-col">
        {GROUPS.map((g) => {
          const active = current === g;
          return (
            <li key={g.tab.href}>
              <Link
                href={g.tab.href}
                aria-current={active ? "page" : undefined}
                className={pill(active)}
              >
                {g.tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The pages inside the current group (for example Shops and owners · Delivery schedules). */
export function AdminSubnav() {
  const pathname = usePathname();
  const pages = groupOf(pathname)?.pages ?? [];
  if (pages.length < 2) return null;
  return (
    <nav aria-label="Pages in this section" className="flex gap-2 overflow-x-auto">
      {pages.map((p) => {
        const active = isOn(pathname, p.href);
        return (
          <Link
            key={p.href}
            href={p.href}
            aria-current={active ? "page" : undefined}
            className={
              "flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-full px-3 text-sm font-semibold " +
              (active ? "bg-action-soft text-action" : "text-muted hover:text-foreground")
            }
          >
            {p.label}
          </Link>
        );
      })}
    </nav>
  );
}
