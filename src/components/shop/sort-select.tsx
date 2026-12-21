"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

type Props = {
  value: string;
  options: { value: string; label: string }[];
  param?: string;
  label?: string;
};

/** Updates ?sort= (or another param) without losing the other filters. */
export function SortSelect({ value, options, param = "sort", label = "Sort by" }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => {
          const next = new URLSearchParams(params.toString());
          next.set(param, e.target.value);
          router.replace(`${pathname}?${next.toString()}`, { scroll: false });
        }}
        className="min-h-10 rounded-lg border border-line bg-white px-3 font-medium"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
