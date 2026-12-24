import Link from "next/link";

const TABS = [
  { key: "current", href: "/seller/orders", label: "Today and upcoming" },
  { key: "history", href: "/seller/orders/history", label: "History" },
] as const;

/** Orders shows today and later; earlier days are under History (owner, 24 Dec). */
export function OrdersTabs({ active }: { active: (typeof TABS)[number]["key"] }) {
  return (
    <nav
      aria-label="Orders views"
      className="grid grid-cols-2 rounded-xl bg-line/60 p-1 text-sm md:max-w-md"
    >
      {TABS.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? "page" : undefined}
          className={
            "flex min-h-10 items-center justify-center rounded-lg px-3 font-semibold " +
            (t.key === active ? "bg-white shadow-sm" : "text-muted hover:text-foreground")
          }
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
