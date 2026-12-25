"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { type DecisionPreview, decideRunAction } from "@/modules/fulfilment/actions";
import {
  type Decision,
  DECISION_HELP,
  DECISION_LABELS,
  decisionText,
  moveBlockedText,
  movePreviewText,
} from "@/modules/fulfilment/logic";
import { dayLabel, formatWindow } from "@/modules/runs/logic";

/**
 * The shop's decision on a closed run (R8.2–R8.3). One tap when it goes ahead; below the
 * minimum the shop chooses Deliver anyway or Move (Move shows what will happen first).
 * Admins use the same panel with a required reason.
 */
export function DecisionPanel({
  runId,
  choices,
  orderCount,
  timeZone,
  asAdmin = false,
}: {
  runId: string;
  choices: Decision[];
  orderCount: number;
  timeZone: string;
  asAdmin?: boolean;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState<Decision | null>(null);
  const [preview, setPreview] = useState<DecisionPreview | null>(null);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const now = new Date();

  function choose(d: Decision) {
    setMessage(null);
    setPreview(null);
    if (d === "pack" && !asAdmin) return decide(d);
    setConfirming(d);
    if (d === "move") {
      start(async () => {
        const r = await decideRunAction({ runId, decision: "move", preview: true });
        if (!r.ok) setMessage(r.message);
        else if ("preview" in r) setPreview(r.preview);
      });
    }
  }

  function decide(d: Decision) {
    start(async () => {
      setMessage(null);
      const r = await decideRunAction({ runId, decision: d, note: asAdmin ? note : undefined });
      if (!r.ok) setMessage(r.message);
      else {
        setConfirming(null);
        router.refresh();
      }
    });
  }

  const targets = preview?.targets
    .map((t) => {
      const s = new Date(t.deliveryStartAt);
      return `${dayLabel(s, now, timeZone) || "Today"} ${formatWindow(s, new Date(t.deliveryEndAt), timeZone)}`;
    })
    .join(", ");

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {choices.map((d) => (
          <button
            key={d}
            type="button"
            disabled={pending}
            onClick={() => choose(d)}
            aria-pressed={confirming === d}
            className={
              "min-h-11 rounded-xl px-4 text-sm font-semibold disabled:opacity-60 " +
              (d === "move" ? "border border-line bg-white" : "bg-action text-action-foreground")
            }
          >
            {DECISION_LABELS[d]}
          </button>
        ))}
      </div>
      {!confirming ? (
        <ul className="space-y-0.5 text-xs text-muted">
          {choices.map((d) => (
            <li key={d}>
              <span className="font-semibold">{DECISION_LABELS[d]}:</span> {DECISION_HELP[d]}
            </li>
          ))}
        </ul>
      ) : null}

      {confirming ? (
        <div className="space-y-2 rounded-xl border border-line bg-surface p-3 text-sm">
          {confirming === "pack" || confirming === "deliver_anyway" ? (
            <p>{decisionText(confirming, orderCount)}</p>
          ) : null}
          {confirming === "move" ? (
            preview ? (
              preview.available ? (
                <p>
                  {movePreviewText({
                    moving: preview.moving,
                    cancelling: preview.cancelling,
                    targets: targets ?? "",
                  })}
                </p>
              ) : (
                <p className="font-semibold text-danger">{moveBlockedText(preview.blocked)}</p>
              )
            ) : message ? null : (
              <p className="text-muted">Checking the next deliveries…</p>
            )
          ) : null}

          {asAdmin ? (
            <div className="space-y-1">
              <label htmlFor={`note-${runId}`} className="block font-semibold">
                Why are you deciding for the shop?
              </label>
              <input
                id={`note-${runId}`}
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, 300))}
                placeholder="e.g. Owner confirmed by phone at 3:20 PM"
                className="block min-h-11 w-full rounded-xl border border-line bg-white px-3"
              />
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            {confirming !== "move" || preview?.available ? (
              <button
                type="button"
                disabled={pending || (asAdmin && note.trim().length < 5)}
                onClick={() => decide(confirming)}
                className="min-h-10 rounded-lg bg-action px-3 font-semibold text-action-foreground disabled:opacity-60"
              >
                {pending ? "Saving…" : `Yes, ${DECISION_LABELS[confirming].toLowerCase()}`}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                setConfirming(null);
                setPreview(null);
                setMessage(null);
              }}
              className="min-h-10 rounded-lg border border-line bg-white px-3 font-semibold"
            >
              Back
            </button>
          </div>
        </div>
      ) : null}

      {message ? (
        <p role="alert" className="text-sm text-danger">
          {message}
        </p>
      ) : null}
    </div>
  );
}
