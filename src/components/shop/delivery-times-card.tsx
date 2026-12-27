import { ClockIcon, StoreIcon } from "@/components/icons";
import { formatPaise } from "@/lib/money";
import type { DeliverySlot } from "@/modules/runs/types";

type Props = {
  sellerName: string;
  isOpen: boolean;
  dropPointName: string | null;
  /** Picture slot for the card (admin-managed). */
  imageUrl: string | null;
  slots: DeliverySlot[];
  /** Placement in the page's grid. */
  className?: string;
};

/**
 * Green card with the shop's upcoming delivery times for the shopper's pickup point. The Mart
 * page puts it under the categories on laptops and after the items on phones.
 */
export function DeliveryTimesCard({
  sellerName,
  isOpen,
  dropPointName,
  imageUrl,
  slots,
  className = "",
}: Props) {
  return (
    <section
      id="delivery-times"
      aria-label={`${sellerName} delivery times`}
      className={`scroll-mt-36 self-start overflow-hidden rounded-2xl bg-card-tint ${className}`}
    >
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl}
          alt=""
          aria-hidden="true"
          className="h-24 w-full object-cover"
          loading="lazy"
        />
      ) : null}
      <div className="space-y-3 p-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-bold text-action md:text-sm">
            <StoreIcon className="size-4 shrink-0" />
            <span className="truncate">{sellerName}</span>
          </p>
          <h2 className="mt-1 text-lg font-extrabold leading-tight">Delivery times</h2>
          <p className="text-xs text-muted md:text-sm">
            {dropPointName ? `To ${dropPointName}` : "Choose a pickup point at the top of the page"}
          </p>
          {!isOpen ? (
            <span className="mt-2 inline-block rounded-full bg-white px-3 py-1 text-xs font-semibold text-danger">
              Closed today
            </span>
          ) : null}
        </div>

        {slots.length ? (
          <ol className="grid gap-2 md:grid-cols-2 lg:grid-cols-1">
            {slots.map((s, i) => {
              const reached = s.totalPaise >= s.minimumPaise;
              const pct =
                s.minimumPaise > 0
                  ? Math.min(100, Math.round((s.totalPaise / s.minimumPaise) * 100))
                  : 100;
              return (
                <li key={s.id} className="rounded-xl bg-white px-3 py-2.5">
                  <p className="flex items-center gap-1.5 text-sm font-bold">
                    <ClockIcon className="size-4 shrink-0 text-action" />
                    {s.dayLabel} · {s.windowLabel}
                  </p>
                  <p className="mt-0.5 flex items-center justify-between gap-2 text-xs text-muted">
                    Order by {s.orderByLabel}
                    {i === 0 ? (
                      <span className="rounded-full bg-action px-2 py-0.5 text-[11px] font-bold text-action-foreground">
                        Next
                      </span>
                    ) : null}
                  </p>
                  <div
                    aria-hidden="true"
                    className="mt-2 h-1.5 overflow-hidden rounded-full bg-progress-track"
                  >
                    <div className="h-full rounded-full bg-progress" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-1 text-xs">
                    {reached ? (
                      <b className="text-action">Minimum reached</b>
                    ) : (
                      <>
                        {formatPaise(s.totalPaise)} of {formatPaise(s.minimumPaise)} minimum
                      </>
                    )}
                  </p>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="text-sm text-muted">
            {dropPointName
              ? `No deliveries to ${dropPointName} are open right now. You can choose another pickup point at the top of the page.`
              : "Delivery times coming soon."}
          </p>
        )}

        <p className="text-xs text-muted">
          Campus orders for the same time are delivered together. Each time has its own minimum.
        </p>
      </div>
    </section>
  );
}
