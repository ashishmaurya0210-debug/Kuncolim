import { ChevronDownIcon } from "@/components/icons";
import { formatPaise } from "@/lib/money";
import type { DeliverySlot } from "@/modules/runs/types";

type Props = {
  sellerName: string;
  isOpen: boolean;
  /** The next delivery for the shopper's pickup point (shown in the header). */
  slot: DeliverySlot;
};

/** Slim card above the categories: how much more the next delivery needs to reach its minimum. */
export function MinimumCard({ sellerName, isOpen, slot }: Props) {
  const remaining = Math.max(0, slot.minimumPaise - slot.totalPaise);
  const pct =
    slot.minimumPaise > 0
      ? Math.min(100, Math.round((slot.totalPaise / slot.minimumPaise) * 100))
      : 100;

  return (
    <section
      aria-label={`${sellerName} next delivery`}
      className="space-y-2 rounded-2xl border border-line bg-white px-4 py-3 md:px-6 md:py-4"
    >
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm md:text-lg">
        <span>
          {!isOpen ? (
            <>
              <b className="text-danger">Closed today</b> · not taking orders
            </>
          ) : remaining > 0 ? (
            <>
              <b>{formatPaise(remaining)} more</b> to reach the minimum
            </>
          ) : (
            <>
              <b className="text-action">Minimum reached</b> — this delivery is going ahead
            </>
          )}
        </span>
        <span className="font-bold tabular-nums">
          {formatPaise(slot.totalPaise)} / {formatPaise(slot.minimumPaise)}
        </span>
      </p>
      <div
        role="progressbar"
        aria-label="Progress to the minimum"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="h-2 overflow-hidden rounded-full bg-progress-track md:h-2.5"
      >
        <div className="h-full rounded-full bg-progress" style={{ width: `${pct}%` }} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs text-muted md:text-sm">
        <span>
          {slot.dayLabel} {slot.windowLabel} · Order by {slot.orderByLabel}
        </span>
        <a
          href="#delivery-times"
          className="-my-2 inline-flex items-center gap-1 py-2 font-semibold text-action"
        >
          All delivery times
          <ChevronDownIcon className="size-4" />
        </a>
      </div>
    </section>
  );
}
