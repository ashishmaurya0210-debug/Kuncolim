"use client";

import { useOptimistic, useState, useTransition } from "react";
import { deleteAdAction, setAdActiveAction } from "@/modules/ads/actions";
import { adStatus } from "@/modules/ads/logic";

export function AdRowActions({
  id,
  title,
  active,
  startsAt,
  endsAt,
}: {
  id: string;
  title: string;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
}) {
  const [pending, start] = useTransition();
  const [on, setOn] = useOptimistic(active);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={`Show ${title}`}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            setOn(!on);
            const r = await setAdActiveAction(id, !on);
            if (!r.ok) setError("Could not change. Try again.");
          })
        }
        className={
          "inline-flex min-h-10 items-center gap-2 rounded-full px-3 text-sm font-semibold " +
          (on ? "bg-action-soft text-action" : "bg-surface text-muted")
        }
      >
        <span
          aria-hidden="true"
          className={"size-2.5 rounded-full " + (on ? "bg-action" : "bg-[#9ca3af]")}
        />
        {/* The switch is on/off; the label also respects the ad's dates. */}
        {adStatus(on, startsAt, endsAt, new Date())}
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(`Delete the ad “${title}”? This cannot be undone.`)) return;
          start(async () => {
            const r = await deleteAdAction(id);
            if (!r.ok) setError("Could not delete. Try again.");
          });
        }}
        className="min-h-10 rounded-lg px-3 text-sm font-semibold text-danger underline"
      >
        Delete
      </button>
      {error ? (
        <p role="alert" className="w-full text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
