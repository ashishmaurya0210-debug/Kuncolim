"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  type CancelKind,
  cancelWarning,
  type RescheduleReason,
  rescheduleReasonText,
} from "@/modules/fulfilment/logic";
import { cancelSuborderAction, rescheduleAction } from "@/modules/orders/actions";
import { PinReveal } from "./receipt-actions";

export type PartActionsProps = {
  suborderId: string;
  shopName: string;
  code: string;
  dropPointName: string;
  freeUntil: string;
  orderBy: string;
  cancel: { allowed: boolean; kind: CancelKind | null };
  cantCollect: {
    allowed: boolean;
    cancelKind: CancelKind | null;
    reschedule:
      | { available: true; runId: string; label: string }
      | { available: false; reason: RescheduleReason | null };
  };
};

const btn = "min-h-11 rounded-xl px-4 text-sm font-semibold disabled:opacity-60";

/** Cancel (before the order-by time) and Can't collect (send a friend, reschedule once, cancel). */
export function PartActions(p: PartActionsProps) {
  const [open, setOpen] = useState<"cancel" | "cant" | null>(null);
  if (!p.cancel.allowed && !p.cantCollect.allowed) return null;
  return (
    <div className="w-full space-y-3">
      <div className="flex flex-wrap justify-end gap-2">
        {p.cantCollect.allowed ? (
          <button
            type="button"
            aria-expanded={open === "cant"}
            onClick={() => setOpen(open === "cant" ? null : "cant")}
            className={btn + " border border-line bg-white"}
          >
            Can&rsquo;t collect?
          </button>
        ) : null}
        {p.cancel.allowed && p.cancel.kind ? (
          <button
            type="button"
            aria-expanded={open === "cancel"}
            onClick={() => setOpen(open === "cancel" ? null : "cancel")}
            className={btn + " text-danger underline-offset-4 hover:underline"}
          >
            Cancel this part
          </button>
        ) : null}
      </div>
      {open === "cancel" && p.cancel.kind ? (
        <CancelConfirm
          suborderId={p.suborderId}
          mode="ordinary"
          kind={p.cancel.kind}
          shopName={p.shopName}
          freeUntil={p.freeUntil}
          orderBy={p.orderBy}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {open === "cant" ? <CantCollect {...p} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

function CancelConfirm({
  suborderId,
  mode,
  kind: initialKind,
  shopName,
  freeUntil,
  orderBy,
  onClose,
}: {
  suborderId: string;
  mode: "ordinary" | "cant_collect";
  kind: CancelKind;
  shopName: string;
  freeUntil: string;
  orderBy: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [kind, setKind] = useState(initialKind);
  const [changed, setChanged] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const recorded = kind !== "free" && kind !== "no_fault";

  return (
    <div
      role="group"
      aria-label={`Cancel the ${shopName} part`}
      className={
        "space-y-2 rounded-xl border p-3 text-sm " +
        (recorded ? "border-amber-300 bg-amber-50" : "border-danger/30 bg-red-50")
      }
    >
      {changed ? (
        <p className="font-semibold">
          The time has moved on since you opened this. Please read again:
        </p>
      ) : null}
      <p>
        Cancel the {shopName} part? {cancelWarning(kind, { freeUntil, orderBy })}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setMessage(null);
              const r = await cancelSuborderAction({ suborderId, mode, expectedKind: kind });
              if (r.status === "error") setMessage(r.message);
              else if (r.status === "confirm") {
                setKind(r.kind);
                setChanged(true);
              } else {
                onClose();
                router.refresh();
              }
            })
          }
          className="min-h-10 rounded-lg bg-danger px-3 font-semibold text-white disabled:opacity-60"
        >
          {pending ? "Cancelling…" : "Yes, cancel"}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="min-h-10 rounded-lg border border-line bg-white px-3 font-semibold"
        >
          Keep it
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

function CantCollect(p: PartActionsProps & { onClose: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState<"menu" | "reschedule" | "cancel">("menu");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const rs = p.cantCollect.reschedule;

  return (
    <section
      aria-label="Can't collect this order"
      className="space-y-3 rounded-xl border border-line bg-surface p-3 text-sm"
    >
      <h3 className="font-bold">Can&rsquo;t collect this order?</h3>

      <div className="space-y-1">
        <p className="font-semibold">1. Send a friend</p>
        <p className="text-muted">
          Give them the order code <span className="font-semibold text-foreground">{p.code}</span>{" "}
          and your PIN. They collect it at {p.dropPointName} in your slot. Share the PIN only with
          someone you trust.
        </p>
        <PinReveal suborderId={p.suborderId} />
      </div>

      <div className="space-y-1">
        <p className="font-semibold">2. Reschedule once</p>
        {rs.available ? (
          step === "reschedule" ? (
            <div className="space-y-2 rounded-lg border border-line bg-white p-3">
              <p>
                Move this order to <span className="font-semibold">{rs.label}</span> at{" "}
                {p.dropPointName}? Items and prices stay the same and you get a new PIN. You can
                reschedule only once, and afterwards the order can&rsquo;t be cancelled the usual
                way.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      setMessage(null);
                      const r = await rescheduleAction({
                        suborderId: p.suborderId,
                        runId: rs.runId,
                      });
                      if (r.status === "error") setMessage(r.message);
                      else if (r.status === "changed") {
                        setMessage(
                          "That delivery is no longer available. The page now shows the next one.",
                        );
                        router.refresh();
                      } else {
                        p.onClose();
                        router.refresh();
                      }
                    })
                  }
                  className="min-h-10 rounded-lg bg-action px-3 font-semibold text-action-foreground disabled:opacity-60"
                >
                  {pending ? "Rescheduling…" : "Yes, reschedule"}
                </button>
                <button
                  type="button"
                  onClick={() => setStep("menu")}
                  className="min-h-10 rounded-lg border border-line bg-white px-3 font-semibold"
                >
                  Back
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-muted">Next delivery: {rs.label}</p>
              <button
                type="button"
                onClick={() => setStep("reschedule")}
                className={btn + " border border-line bg-white"}
              >
                Reschedule
              </button>
            </div>
          )
        ) : (
          <p className="text-muted">{rescheduleReasonText(rs.reason)}</p>
        )}
      </div>

      {p.cantCollect.cancelKind ? (
        <div className="space-y-1">
          <p className="font-semibold">3. Cancel</p>
          {step === "cancel" ? (
            <CancelConfirm
              suborderId={p.suborderId}
              mode="cant_collect"
              kind={p.cantCollect.cancelKind}
              shopName={p.shopName}
              freeUntil={p.freeUntil}
              orderBy={p.orderBy}
              onClose={p.onClose}
            />
          ) : (
            <button
              type="button"
              onClick={() => setStep("cancel")}
              className={btn + " text-danger underline-offset-4 hover:underline"}
            >
              Cancel this part
            </button>
          )}
        </div>
      ) : null}

      {message ? (
        <p role="alert" className="text-danger">
          {message}
        </p>
      ) : null}
    </section>
  );
}
