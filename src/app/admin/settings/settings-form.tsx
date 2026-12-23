"use client";

import { useState, useTransition } from "react";
import { FormMessage } from "@/components/form";
import { saveDeliverySettingsAction } from "@/modules/schedules/actions";

const inputClass =
  "block min-h-11 w-full rounded-xl border border-line bg-white px-3 text-base outline-none focus:ring-2 focus:ring-action";

export function DeliverySettingsForm(props: { bookingDays: number; minCutoffGapMinutes: number }) {
  const [bookingDays, setBookingDays] = useState(String(props.bookingDays));
  const [gap, setGap] = useState(String(props.minCutoffGapMinutes));
  const [message, setMessage] = useState<{ status: "success" | "error"; text: string } | null>(
    null,
  );
  const [pending, start] = useTransition();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveDeliverySettingsAction({ bookingDays, minCutoffGapMinutes: gap });
          setMessage(
            r.ok ? { status: "success", text: "Saved." } : { status: "error", text: r.message },
          );
        });
      }}
      className="max-w-md space-y-4 rounded-2xl border border-line bg-white p-4"
    >
      <div className="space-y-1">
        <label htmlFor="booking-days" className="block text-sm font-semibold">
          Booking window (days after today)
        </label>
        <input
          id="booking-days"
          inputMode="numeric"
          value={bookingDays}
          onChange={(e) => setBookingDays(e.target.value.replace(/\D/g, "").slice(0, 2))}
          className={inputClass}
        />
        <p className="text-xs text-muted">
          0 = today only. Students can pick any open run in this window.
        </p>
      </div>
      <div className="space-y-1">
        <label htmlFor="cutoff-gap" className="block text-sm font-semibold">
          Minimum gap between order-by and delivery (minutes)
        </label>
        <input
          id="cutoff-gap"
          inputMode="numeric"
          value={gap}
          onChange={(e) => setGap(e.target.value.replace(/\D/g, "").slice(0, 3))}
          className={inputClass}
        />
        <p className="text-xs text-muted">Applies when a schedule is next saved.</p>
      </div>
      <button
        type="submit"
        disabled={pending}
        className="min-h-11 rounded-xl bg-action px-5 font-semibold text-action-foreground disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save settings"}
      </button>
      {message ? <FormMessage status={message.status} message={message.text} /> : null}
    </form>
  );
}
