"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { formatPaise } from "@/lib/money";
import {
  markArrivedAction,
  pickupAction,
  type PickupResult,
  reportNoShowAction,
} from "@/modules/fulfilment/actions";
import { pickupMessage } from "@/modules/fulfilment/logic";
import { dayLabel, formatClock } from "@/modules/runs/logic";

/** Keeps the gate list current while the seller hands over (every 30 s). */
export function AutoRefresh({ seconds = 30 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}

export function ArrivedButton({
  runId,
  dropPointId,
  dropPointName,
}: {
  runId: string;
  dropPointId: string;
  dropPointName: string;
}) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-1">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await markArrivedAction({ runId, dropPointId });
            if (!r.ok) setMessage(r.message);
            else router.refresh();
          })
        }
        className="flex min-h-12 w-full items-center justify-center rounded-xl bg-action px-5 font-semibold text-action-foreground disabled:opacity-60"
      >
        {pending ? "Saving…" : `I have arrived at ${dropPointName}`}
      </button>
      {message ? (
        <p role="alert" className="text-sm text-danger">
          {message}
        </p>
      ) : null}
    </div>
  );
}

const tones = {
  ok: "border-action bg-action-soft",
  warn: "border-amber-300 bg-amber-50",
  error: "border-danger/40 bg-red-50",
};

/**
 * Code + PIN check, then the exact cash due, then handover (R8.6). Handover, cash and PIN use
 * are recorded together by the server; a second tap or a second phone gets "already collected".
 */
export function PickupDesk({ timeZone }: { timeZone: string }) {
  const router = useRouter();
  const [code, setCode] = useState("KN");
  const [pin, setPin] = useState("");
  const [result, setResult] = useState<PickupResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // Each check gets a number; a reply for an older code or PIN is ignored.
  const latest = useRef(0);

  function forget() {
    latest.current += 1;
    setResult(null);
    setError(null);
  }

  function reset() {
    forget();
    setCode("KN");
    setPin("");
  }

  function check() {
    const mine = ++latest.current;
    start(async () => {
      setError(null);
      const r = await pickupAction({ code, pin, complete: false });
      if (mine !== latest.current) return;
      if ("ok" in r) setError(r.message);
      else setResult(r);
    });
  }

  function handOver() {
    if (!result || result.status !== "ok") return;
    const mine = ++latest.current;
    start(async () => {
      setError(null);
      const r = await pickupAction({ code, pin, codPaise: result.codDuePaise, complete: true });
      if (mine !== latest.current) return;
      if ("ok" in r) setError(r.message);
      else {
        setResult(r);
        if (r.status === "collected") router.refresh();
      }
    });
  }

  const when = result?.deliveryStartAt
    ? (() => {
        const d = new Date(result.deliveryStartAt);
        return `${dayLabel(d, new Date(), timeZone) || "today"} at ${formatClock(d, timeZone)}`;
      })()
    : undefined;
  const msg = result
    ? pickupMessage({
        status: result.status,
        attemptsLeft: result.attemptsLeft,
        dropPoint: result.dropPoint,
        codDue: result.codDuePaise != null ? formatPaise(result.codDuePaise) : undefined,
        when,
      })
    : null;

  return (
    <section
      aria-labelledby="desk"
      className="space-y-3 rounded-2xl border border-line bg-white p-4"
    >
      <h2 id="desk" className="font-bold">
        Hand over an order
      </h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          check();
        }}
        className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end"
      >
        <div className="space-y-1">
          <label htmlFor="pickup-code" className="block text-sm font-semibold">
            Order code
          </label>
          <input
            id="pickup-code"
            value={code}
            onChange={(e) => {
              setCode(
                e.target.value
                  .toUpperCase()
                  .replace(/[^A-Z0-9-]/g, "")
                  .slice(0, 16),
              );
              // A new order code needs that student's PIN, never the previous one.
              setPin("");
              forget();
            }}
            autoCapitalize="characters"
            autoComplete="off"
            className="block min-h-12 w-full rounded-xl border border-line px-3 text-lg font-bold tabular-nums"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="pickup-pin" className="block text-sm font-semibold">
            PIN
          </label>
          <input
            id="pickup-pin"
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/\D/g, "").slice(0, 4));
              forget();
            }}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            className="block min-h-12 w-32 rounded-xl border border-line px-3 text-center font-mono text-xl tracking-[0.3em]"
          />
        </div>
        <button
          type="submit"
          disabled={pending || code.length < 4 || pin.length !== 4}
          className="min-h-12 rounded-xl bg-action px-5 font-semibold text-action-foreground disabled:opacity-60"
        >
          {pending && !result ? "Checking…" : "Check"}
        </button>
      </form>

      {msg ? (
        <div role="status" className={"space-y-2 rounded-xl border p-3 text-sm " + tones[msg.tone]}>
          <p className="font-semibold">{msg.text}</p>
          {result?.status === "ok" ? (
            <>
              <ul>
                {result.items?.map((i) => (
                  <li key={`${i.name}-${i.packSize}`}>
                    {i.quantity} × {i.name}
                    {[i.packSize, ...i.options].filter(Boolean).length ? (
                      <span className="text-muted">
                        {" "}
                        · {[i.packSize, ...i.options].filter(Boolean).join(" · ")}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
              <p className="text-lg font-bold">
                Take {formatPaise(result.codDuePaise ?? 0)} in cash
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={handOver}
                  className="min-h-12 rounded-xl bg-action px-5 font-semibold text-action-foreground disabled:opacity-60"
                >
                  {pending
                    ? "Saving…"
                    : `Cash ${formatPaise(result.codDuePaise ?? 0)} received — hand over`}
                </button>
                <button
                  type="button"
                  onClick={reset}
                  className="min-h-12 rounded-xl border border-line bg-white px-4 font-semibold"
                >
                  Cancel
                </button>
              </div>
            </>
          ) : result?.status === "collected" ? (
            <button
              type="button"
              onClick={reset}
              className="min-h-11 rounded-xl border border-line bg-white px-4 font-semibold"
            >
              Next order
            </button>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </section>
  );
}

export function NoShowButton({ suborderId, code }: { suborderId: string; code: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-10 rounded-lg px-2 text-sm font-semibold text-danger underline-offset-4 hover:underline"
      >
        Report no-show
      </button>
    );
  }
  return (
    <div className="w-full space-y-2 rounded-xl border border-line bg-surface p-3 text-sm">
      <label htmlFor={`ns-${suborderId}`} className="block font-semibold">
        {code} didn&rsquo;t come. Anything the team should know?
      </label>
      <input
        id={`ns-${suborderId}`}
        value={note}
        onChange={(e) => setNote(e.target.value.slice(0, 300))}
        placeholder="e.g. Waited until 6:10 PM, called twice"
        className="block min-h-11 w-full rounded-xl border border-line bg-white px-3"
      />
      <p className="text-xs text-muted">The Kuncolim team checks every report before it counts.</p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await reportNoShowAction({ suborderId, note });
              if (!r.ok) setMessage(r.message);
              else router.refresh();
            })
          }
          className="min-h-10 rounded-lg bg-danger px-3 font-semibold text-white disabled:opacity-60"
        >
          {pending ? "Sending…" : "Send report"}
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
