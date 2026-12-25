import type { Metadata } from "next";
import { requireViewer } from "@/modules/auth/session";
import { listAds } from "@/modules/ads/queries";
import { PLACEMENT_LABELS } from "@/modules/ads/types";
import { AdForm } from "./ad-form";
import { AdRowActions } from "./ad-row-actions";

export const metadata: Metadata = { title: "Ads" };

const ist = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

function schedule(startsAt: string | null, endsAt: string | null) {
  if (!startsAt && !endsAt) return "Any time";
  if (startsAt && endsAt)
    return `${ist.format(new Date(startsAt))} – ${ist.format(new Date(endsAt))}`;
  return startsAt
    ? `From ${ist.format(new Date(startsAt))}`
    : `Until ${ist.format(new Date(endsAt!))}`;
}

export default async function AdminAdsPage() {
  const viewer = await requireViewer("/admin/ads");
  const ads = viewer.marketId ? await listAds(viewer.marketId) : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Ads</h1>
        <p className="mt-1 text-sm text-muted">
          A “Sponsored” column appears on the right of Mart or Food Court on laptops while an ad is
          showing. With no ad showing, the products use the full width.
        </p>
      </div>

      <section aria-labelledby="ads-list" className="space-y-3">
        <h2 id="ads-list" className="text-lg font-bold">
          Your ads ({ads.length})
        </h2>
        {ads.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line p-4 text-sm text-muted">
            No ads yet. Add one below.
          </p>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {ads.map((a) => (
              <li key={a.id} className="flex gap-4 rounded-2xl border border-line bg-white p-4">
                <div className="grid h-28 w-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-surface text-xs text-muted">
                  {a.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={a.imageUrl} alt="" className="size-full object-cover" />
                  ) : (
                    "No picture"
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                    {PLACEMENT_LABELS[a.placement]}
                  </p>
                  <p className="font-bold">{a.title}</p>
                  {a.subtitle ? <p className="text-sm text-muted">{a.subtitle}</p> : null}
                  <p className="text-xs text-muted">
                    {schedule(a.startsAt, a.endsAt)}
                    {a.linkPath ? ` · opens ${a.linkPath}` : ""}
                  </p>
                  <AdRowActions
                    id={a.id}
                    title={a.title}
                    active={a.active}
                    startsAt={a.startsAt}
                    endsAt={a.endsAt}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        aria-labelledby="ads-new"
        className="max-w-2xl space-y-3 rounded-2xl border border-line bg-white p-4 md:p-6"
      >
        <h2 id="ads-new" className="text-lg font-bold">
          Add an ad
        </h2>
        <AdForm />
      </section>
    </div>
  );
}
