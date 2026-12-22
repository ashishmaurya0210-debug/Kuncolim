/**
 * Kuncolim mark: a shopping bag with a leaf and a rounded "K".
 * Colours come from the theme (--logo-bag, --logo-mark) so it turns
 * black/yellow on Mart and white/red on Food Court.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={className}>
      {/* Leaf */}
      <path
        d="M29.6 14c.4-5.6 4.4-9.5 10.9-10.2-.3 6.4-4.6 10.4-10.9 10.2Z"
        fill="var(--logo-bag)"
      />
      {/* Handle */}
      <path
        d="M17.2 16.5v-1.6a6.8 6.8 0 0 1 13.6 0v1.6"
        fill="none"
        stroke="var(--logo-bag)"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      {/* Bag, slightly wider at the base */}
      <path
        d="M12.6 15.2h22.8a3.4 3.4 0 0 1 3.4 3.2l1.4 21.1a4.6 4.6 0 0 1-4.6 4.9H12.4a4.6 4.6 0 0 1-4.6-4.9l1.4-21.1a3.4 3.4 0 0 1 3.4-3.2Z"
        fill="var(--logo-bag)"
      />
      {/* K */}
      <path
        d="M19 22.4v15.2M30.2 22.4l-9.4 8.1M22.6 29.1l7.8 8.5"
        fill="none"
        stroke="var(--logo-mark)"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ size = "md" }: { size?: "sm" | "md" }) {
  return (
    <span className="flex items-center gap-1 md:gap-2">
      <LogoMark
        className={
          size === "sm" ? "size-8 shrink-0" : "size-7 shrink-0 md:size-10 md:-mt-1 xl:size-12"
        }
      />
      <span
        className={
          "font-extrabold tracking-[-0.03em] text-[var(--logo-word)] " +
          (size === "sm" ? "text-xl" : "text-[19px] md:text-[26px] xl:text-[34px]")
        }
      >
        Kuncolim
      </span>
    </span>
  );
}
