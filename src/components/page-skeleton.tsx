/**
 * Instant placeholder while a page's data loads (Next.js `loading.tsx`). It is prefetched with
 * links, so a tap shows it at once; the header and the seller/admin menus stay in place.
 */
export function PageSkeleton({ variant = "list" }: { variant?: "list" | "shop" }) {
  const block = "rounded-xl bg-line/70 motion-safe:animate-pulse";
  return (
    <div role="status" aria-label="Loading" className="space-y-4">
      <span className="sr-only">Loading…</span>
      <div className={`${block} h-7 w-48`} />
      {variant === "shop" ? (
        <>
          <div className="flex gap-2 overflow-hidden">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={`${block} h-10 w-24 shrink-0`} />
            ))}
          </div>
          <ul className="grid grid-cols-2 gap-2.5 md:grid-cols-[repeat(auto-fill,minmax(220px,1fr))] md:gap-5">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <li key={i} className="space-y-3 rounded-2xl border border-line bg-white p-3">
                <div className={`${block} aspect-square w-full`} />
                <div className={`${block} h-4 w-3/4`} />
                <div className={`${block} h-4 w-1/3`} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <ul className="space-y-3">
          {[0, 1, 2].map((i) => (
            <li key={i} className="space-y-3 rounded-2xl border border-line bg-white p-4">
              <div className={`${block} h-5 w-2/3`} />
              <div className={`${block} h-4 w-full`} />
              <div className={`${block} h-4 w-1/2`} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
