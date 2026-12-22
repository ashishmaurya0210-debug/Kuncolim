"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { SearchIcon } from "@/components/icons";
import { modeFromPath } from "@/lib/mode";

/**
 * One search box in the header. On Mart it searches the current department's shop;
 * on Food Court it searches dishes and restaurants.
 */
export function HeaderSearch() {
  const pathname = usePathname();
  const params = useSearchParams();
  const mode = modeFromPath(pathname);

  const martDept = pathname.startsWith("/mart/") ? pathname.split("/")[2] : null;
  const action = mode === "food" ? "/food" : martDept ? `/mart/${martDept}` : "/mart";
  const placeholder =
    mode === "food"
      ? "Search dishes or restaurants"
      : `Search ${martDept ? decodeURIComponent(martDept).replace(/-/g, " ") : "groceries"}`;
  const q = params.get("q") ?? "";

  return (
    <form
      action={action}
      role="search"
      className="flex min-h-12 w-full min-w-0 items-center gap-3 rounded-xl bg-white px-4 shadow-sm ring-1 ring-black/5 md:min-h-14 md:px-4 xl:px-5"
    >
      <SearchIcon className="size-5 shrink-0 text-search-icon md:size-6" />
      <label htmlFor="site-search" className="sr-only">
        {placeholder}
      </label>
      <input
        key={`${action}:${q}`}
        id="site-search"
        name="q"
        type="search"
        defaultValue={q}
        placeholder={placeholder}
        maxLength={60}
        className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-[#6b7280] md:text-[17px]"
      />
    </form>
  );
}
