import { StoreIcon } from "@/components/icons";
import { formatPaise } from "@/lib/money";
import type { RunSummary } from "@/modules/runs/types";

type Props = {
  sellerName: string;
  isOpen: boolean;
  dropPointName: string | null;
  /** Picture slot for the card (admin-managed). */
  imageUrl: string | null;
  run: RunSummary | null;
};

/** Light-green card above the Mart grid: shop, next drop, and progress to the run minimum. */
export function ShopRunCard({ sellerName, isOpen, dropPointName, imageUrl, run }: Props) {
  const pct = run ? Math.min(100, Math.round((run.totalPaise / run.minimumPaise) * 100)) : 0;
  const remaining = run ? Math.max(0, run.minimumPaise - run.totalPaise) : 0;

  return (
    <section
      aria-label={`${sellerName} delivery`}
      className="grid grid-cols-[1fr_1fr] items-center gap-3 overflow-hidden rounded-2xl bg-card-tint px-4 py-4 md:gap-6 md:px-8 md:py-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1fr)] lg:min-h-36"
    >
      <div className="min-w-0 md:py-6">
        <p className="flex items-center gap-1.5 text-xs font-bold text-action md:text-base">
          <StoreIcon className="size-4 shrink-0 md:size-5" />
          <span className="truncate">{sellerName}</span>
        </p>
        <p className="mt-1 text-base font-extrabold leading-tight tracking-tight md:mt-2 md:text-[32px]">
          {run ? `Next drop · ${run.dropWindowLabel}` : "Delivery times coming soon"}
        </p>
        <p className="mt-1 text-xs text-muted md:mt-2 md:text-lg">
          {run
            ? [`Order by ${run.orderByLabel}`, dropPointName].filter(Boolean).join(" · ")
            : dropPointName
              ? `Pickup at ${dropPointName}`
              : null}
        </p>
        {!isOpen ? (
          <span className="mt-2 inline-block rounded-full bg-white px-3 py-1 text-xs font-semibold text-danger">
            Closed today
          </span>
        ) : null}
      </div>

      {/* Picture slot (filled by an admin later); hidden on phones like the design. */}
      <div aria-hidden="true" className="hidden h-full min-h-36 self-stretch lg:block">
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl} alt="" className="size-full object-cover" loading="lazy" />
        ) : null}
      </div>

      <div className="min-w-0 md:py-6">
        <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs font-bold md:text-lg">
          <span>Campus orders</span>
          {run ? (
            <span>
              {formatPaise(run.totalPaise)} / {formatPaise(run.minimumPaise)}
            </span>
          ) : null}
        </p>
        {run ? (
          <>
            <div
              role="progressbar"
              aria-label="Progress to the run minimum"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              className="mt-2 h-2 overflow-hidden rounded-full bg-progress-track md:mt-3 md:h-2.5"
            >
              <div className="h-full rounded-full bg-progress" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-2 text-xs text-muted md:mt-3 md:text-lg">
              {remaining > 0 ? (
                <>
                  <b className="text-foreground">{formatPaise(remaining)} more</b> to reach the
                  minimum
                </>
              ) : (
                <b className="text-action">Minimum reached — this run is going</b>
              )}
            </p>
          </>
        ) : (
          <p className="mt-1 text-xs text-muted md:mt-2 md:text-base">
            Orders from campus are combined into one delivery run. Progress to the run minimum shows
            here.
          </p>
        )}
      </div>
    </section>
  );
}
