import Link from "next/link";
import { ClockIcon } from "@/components/icons";
import { formatPaise } from "@/lib/money";
import { formatDistance } from "@/modules/catalogue/logic";
import type { RestaurantListing } from "@/modules/catalogue/queries";
import type { RunSummary } from "@/modules/runs/types";

type Props = {
  restaurant: RestaurantListing;
  href: string;
  /** Matching dishes when the list is filtered or searched. */
  highlight: string | null;
  run: RunSummary | null;
};

export function RestaurantCard({ restaurant: r, href, highlight, run }: Props) {
  const pct = run ? Math.min(100, Math.round((run.totalPaise / run.minimumPaise) * 100)) : 0;
  const remaining = run ? Math.max(0, run.minimumPaise - run.totalPaise) : 0;
  const meta = [r.tagNames.slice(0, 2).join(" · "), formatDistance(r.distanceM)]
    .filter(Boolean)
    .join(" · ");

  return (
    <Link
      href={href}
      className="block h-full overflow-hidden rounded-2xl border border-line bg-white transition hover:shadow-md"
    >
      <div className="relative h-44 bg-card-tint md:h-52">
        {r.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={r.imageUrl} alt="" className="size-full object-cover" loading="lazy" />
        ) : (
          <span aria-hidden="true" className="grid size-full place-items-center text-7xl">
            {r.illustration}
          </span>
        )}
        {!r.isOpen ? (
          <span className="absolute left-3 top-3 rounded-full bg-white px-3 py-1 text-xs font-semibold text-danger shadow">
            Closed today
          </span>
        ) : null}
      </div>
      <div className="space-y-1.5 p-4 md:p-5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-lg font-bold">{r.name}</h3>
          {r.rating != null ? (
            <span className="shrink-0 rounded-md bg-rating px-2 py-0.5 text-sm font-bold text-white">
              ★ {r.rating.toFixed(1)}
            </span>
          ) : null}
        </div>
        {meta ? <p className="text-sm text-muted">{meta}</p> : null}
        {highlight ? <p className="text-sm font-semibold text-action">{highlight}</p> : null}

        {run ? (
          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-1.5 font-semibold">
                <ClockIcon className="size-4" />
                {run.dropWindowLabel}
              </span>
              <span className="text-muted">Order by {run.orderByLabel}</span>
            </div>
            <div
              role="progressbar"
              aria-label="Progress to the run minimum"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              className="h-1.5 overflow-hidden rounded-full bg-progress-track"
            >
              <div className="h-full rounded-full bg-progress" style={{ width: `${pct}%` }} />
            </div>
            <p className="text-sm text-muted">
              {remaining > 0
                ? `${formatPaise(remaining)} to reach ${formatPaise(run.minimumPaise)}`
                : "Minimum reached"}
            </p>
          </div>
        ) : null}
      </div>
    </Link>
  );
}
