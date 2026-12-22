"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDownIcon, SlidersIcon } from "@/components/icons";

type Props = {
  value: string;
  options: { value: string; label: string }[];
  param?: string;
  label?: string;
};

/**
 * "Sort by" button. A native select sits on top (invisible) so keyboard, screen
 * readers and phones get the platform picker. Keeps the other filters in the URL.
 */
export function SortSelect({ value, options, param = "sort", label = "Sort by" }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const current = options.find((o) => o.value === value);
  const shown = !current || current.value === options[0]?.value ? label : current.label;

  return (
    <div className="relative inline-flex min-h-10 items-center gap-2 rounded-xl border border-line bg-white px-3 text-sm font-semibold md:min-h-12 md:gap-3 md:px-4 md:text-base">
      <SlidersIcon className="hidden size-5 md:block" />
      <span aria-hidden="true">{shown}</span>
      <ChevronDownIcon className="size-4 md:ml-6" />
      <select
        aria-label={label}
        value={value}
        onChange={(e) => {
          const next = new URLSearchParams(params.toString());
          next.set(param, e.target.value);
          router.replace(`${pathname}?${next.toString()}`, { scroll: false });
        }}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
