"use client";

import { useState, useTransition } from "react";
import { FormMessage } from "@/components/form";
import { saveMarketSettingsAction } from "@/modules/fulfilment/actions";
import {
  MARKET_SETTING_FIELDS,
  type MarketSettings,
  SETTING_GROUPS,
} from "@/modules/fulfilment/logic";

const inputClass =
  "block min-h-11 w-full rounded-xl border bg-white px-3 text-base outline-none focus:ring-2 focus:ring-action";

/** Every admin-editable market setting (R9.1, R7.6, R8.3, R8.6). Audited on save. */
export function DeliverySettingsForm({ settings }: { settings: MarketSettings }) {
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(MARKET_SETTING_FIELDS.map((f) => [f.key, String(settings[f.key])])),
  );
  const [message, setMessage] = useState<{
    status: "success" | "error";
    text: string;
    field?: string;
  } | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveMarketSettingsAction(values);
          setMessage(
            r.ok
              ? { status: "success", text: "Saved." }
              : { status: "error", text: r.message, field: "field" in r ? r.field : undefined },
          );
        });
      }}
      className="max-w-xl space-y-4 rounded-2xl border border-line bg-white p-4"
    >
      {SETTING_GROUPS.map((group) => (
        <fieldset key={group} className="space-y-4">
          <legend className="text-base font-bold">{group}</legend>
          {MARKET_SETTING_FIELDS.filter((f) => f.group === group).map((f) => (
            <div key={f.key} className="space-y-1">
              <label htmlFor={`s-${f.key}`} className="block text-sm font-semibold">
                {f.label}
              </label>
              <input
                id={`s-${f.key}`}
                inputMode="numeric"
                value={values[f.key] ?? ""}
                aria-invalid={message?.field === f.key ? true : undefined}
                onChange={(e) =>
                  setValues({ ...values, [f.key]: e.target.value.replace(/\D/g, "").slice(0, 3) })
                }
                className={
                  inputClass + (message?.field === f.key ? " border-danger" : " border-line")
                }
              />
              <p className="text-xs text-muted">
                {f.hint} Allowed: {f.min}–{f.max}.
              </p>
            </div>
          ))}
        </fieldset>
      ))}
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
