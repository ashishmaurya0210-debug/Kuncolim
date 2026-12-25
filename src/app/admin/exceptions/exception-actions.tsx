"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  adminCancelAction,
  decideRequestAction,
  resetPinAction,
  resolveNoShowAction,
} from "@/modules/fulfilment/actions";

type Choice = {
  label: string;
  tone: "primary" | "danger" | "plain";
  run: (note: string, flag: boolean) => Promise<{ ok: true } | { ok: false; message: string }>;
};

/** Buttons that each need a short written reason (all admin decisions are audited). */
function NoteForm({
  id,
  prompt,
  placeholder,
  choices,
  flagLabel,
}: {
  id: string;
  prompt: string;
  placeholder: string;
  choices: Choice[];
  flagLabel?: string;
}) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [flag, setFlag] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const tone = {
    primary: "bg-action text-action-foreground",
    danger: "bg-danger text-white",
    plain: "border border-line bg-white",
  };
  return (
    <div className="space-y-2 text-sm">
      <label htmlFor={`note-${id}`} className="block font-semibold">
        {prompt}
      </label>
      <input
        id={`note-${id}`}
        value={note}
        onChange={(e) => setNote(e.target.value.slice(0, 300))}
        placeholder={placeholder}
        className="block min-h-11 w-full rounded-xl border border-line bg-white px-3"
      />
      {flagLabel ? (
        <label className="flex min-h-10 items-center gap-2">
          <input
            type="checkbox"
            checked={flag}
            onChange={(e) => setFlag(e.target.checked)}
            className="size-5"
          />
          {flagLabel}
        </label>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {choices.map((c) => (
          <button
            key={c.label}
            type="button"
            disabled={pending || note.trim().length < 5}
            onClick={() =>
              start(async () => {
                setMessage(null);
                const r = await c.run(note, flag);
                if (!r.ok) setMessage(r.message);
                else router.refresh();
              })
            }
            className={"min-h-10 rounded-lg px-3 font-semibold disabled:opacity-60 " + tone[c.tone]}
          >
            {pending ? "Saving…" : c.label}
          </button>
        ))}
      </div>
      {message ? (
        <p role="alert" className="text-danger">
          {message}
        </p>
      ) : null}
    </div>
  );
}

export function RequestDecision({
  requestId,
  approveLabel,
}: {
  requestId: string;
  approveLabel: string;
}) {
  return (
    <NoteForm
      id={requestId}
      prompt="Your note (shown to the shop)"
      placeholder="e.g. Checked with the student by phone"
      choices={[
        {
          label: approveLabel,
          tone: "danger",
          run: (note) => decideRequestAction({ requestId, approve: true, note }),
        },
        {
          label: "Reject",
          tone: "plain",
          run: (note) => decideRequestAction({ requestId, approve: false, note }),
        },
      ]}
    />
  );
}

export function ResetPin({ suborderId }: { suborderId: string }) {
  return (
    <NoteForm
      id={suborderId}
      prompt="Why reset? The student gets a new PIN."
      placeholder="e.g. Student showed college ID at the gate"
      choices={[
        {
          label: "Reset PIN",
          tone: "primary",
          run: (reason) => resetPinAction({ suborderId, reason }),
        },
      ]}
    />
  );
}

export function ResolveNoShow({ suborderId }: { suborderId: string }) {
  return (
    <NoteForm
      id={suborderId}
      prompt="How did you check?"
      placeholder="e.g. Arrival time matches; student didn’t answer calls"
      flagLabel="The shop was late or absent (counts against the shop)"
      choices={[
        {
          label: "Confirm no-show",
          tone: "danger",
          run: (note, flag) =>
            resolveNoShowAction({ suborderId, verdict: "confirmed", note, sellerFailure: flag }),
        },
        {
          label: "Reject (not the student\u2019s fault)",
          tone: "plain",
          run: (note, flag) =>
            resolveNoShowAction({ suborderId, verdict: "rejected", note, sellerFailure: flag }),
        },
      ]}
    />
  );
}

export function CancelOrder({ suborderId }: { suborderId: string }) {
  return (
    <NoteForm
      id={suborderId}
      prompt="Close this order. What happened?"
      placeholder="e.g. Student and shop agreed it can't be delivered"
      flagLabel="The shop caused this (counts against the shop)"
      choices={[
        {
          label: "Close order (no penalty for the student)",
          tone: "danger",
          run: (reason, flag) => adminCancelAction({ suborderId, reason, sellerFailure: flag }),
        },
      ]}
    />
  );
}
