"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { sellerRequestAction } from "@/modules/fulfilment/actions";

/**
 * A seller asks the Kuncolim team to cancel an order or a whole delivery, or reports an
 * accepted item it can't supply (R8.9, R7.4). Nothing changes until an admin approves.
 */
export function RequestButton({
  kind,
  targetId,
  label,
  prompt,
}: {
  kind: "cancel_order" | "cancel_run" | "cant_supply";
  targetId: string;
  label: string;
  prompt: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (done) return <p className="text-sm font-semibold text-action">{done}</p>;
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-10 rounded-lg px-2 text-sm font-semibold text-danger underline-offset-4 hover:underline"
      >
        {label}
      </button>
    );
  }
  return (
    <div className="w-full space-y-2 rounded-xl border border-line bg-surface p-3 text-sm">
      <label htmlFor={`reason-${kind}-${targetId}`} className="block font-semibold">
        {prompt}
      </label>
      <textarea
        id={`reason-${kind}-${targetId}`}
        value={reason}
        onChange={(e) => setReason(e.target.value.slice(0, 300))}
        rows={2}
        className="block w-full rounded-xl border border-line bg-white px-3 py-2"
      />
      <p className="text-xs text-muted">
        The Kuncolim team reviews this. Nothing changes for the student until they approve.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending || reason.trim().length < 3}
          onClick={() =>
            start(async () => {
              setMessage(null);
              const r = await sellerRequestAction({ kind, targetId, reason });
              if (!r.ok) setMessage(r.message);
              else {
                setDone(
                  r.already
                    ? "Already sent — waiting for the Kuncolim team."
                    : "Sent to the Kuncolim team.",
                );
                router.refresh();
              }
            })
          }
          className="min-h-10 rounded-lg bg-danger px-3 font-semibold text-white disabled:opacity-60"
        >
          {pending ? "Sending…" : "Send request"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="min-h-10 rounded-lg border border-line bg-white px-3 font-semibold"
        >
          Back
        </button>
      </div>
      {message ? (
        <p role="alert" className="text-danger">
          {message}
        </p>
      ) : null}
    </div>
  );
}
