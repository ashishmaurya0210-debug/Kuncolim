"use client";

import { useState, useTransition } from "react";
import { FormMessage } from "@/components/form";
import { saveScheduleAction } from "@/modules/schedules/actions";
import { DAY_NAMES, describeDays, minutesBetween } from "@/modules/schedules/schemas";
import type { ScheduleView } from "@/modules/schedules/queries";

type Point = { id: string; name: string };

const inputClass =
  "block min-h-11 w-full rounded-xl border border-line bg-white px-3 text-base outline-none focus:ring-2 focus:ring-action";

function rupees(paise: number) {
  return String(paise / 100);
}

/** Edits one schedule (or creates one when `schedule` is null). */
function ScheduleForm({
  sellerId,
  schedule,
  dropPoints,
  gapMinutes,
  onDone,
}: {
  sellerId: string;
  schedule: ScheduleView | null;
  dropPoints: Point[];
  gapMinutes: number;
  onDone: (saved?: string) => void;
}) {
  const [days, setDays] = useState<number[]>(schedule?.days ?? [1, 2, 3, 4, 5, 6, 7]);
  const [cutoff, setCutoff] = useState(schedule?.cutoff ?? "");
  const [start, setStart] = useState(schedule?.start ?? "");
  const [end, setEnd] = useState(schedule?.end ?? "");
  const [minimum, setMinimum] = useState(schedule ? rupees(schedule.minimumPaise) : "");
  const [points, setPoints] = useState<string[]>(
    schedule?.dropPointIds.filter((id) => dropPoints.some((p) => p.id === id)) ??
      dropPoints.map((p) => p.id),
  );
  const [active, setActive] = useState(schedule?.active ?? true);
  const [confirm, setConfirm] = useState<{ runsUpdated: number; runsKept: number } | null>(null);
  const [message, setMessage] = useState<{ status: "error" | "success"; text: string } | null>(
    null,
  );
  const [pending, startTransition] = useTransition();
  const id = schedule?.id ?? "new";

  const gapOk = !cutoff || !start || minutesBetween(cutoff, start) >= gapMinutes;

  function save(confirmed: boolean) {
    setMessage(null);
    startTransition(async () => {
      const r = await saveScheduleAction({
        scheduleId: schedule?.id ?? null,
        sellerId,
        days,
        cutoff,
        start,
        end,
        minimum,
        dropPointIds: points,
        active,
        confirm: confirmed,
      });
      if (r.status === "confirm") setConfirm({ runsUpdated: r.runsUpdated, runsKept: r.runsKept });
      else if (r.status === "error") {
        setConfirm(null);
        setMessage({ status: "error", text: r.message });
      } else {
        setConfirm(null);
        onDone(
          r.runsKept > 0
            ? `Schedule saved. ${r.runsKept} run${r.runsKept === 1 ? "" : "s"} that already ${r.runsKept === 1 ? "has" : "have"} orders keep${r.runsKept === 1 ? "s" : ""} the old times and minimum.`
            : "Schedule saved.",
        );
      }
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(false);
      }}
      className="space-y-4"
      aria-label={schedule ? "Edit schedule" : "New schedule"}
    >
      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold">Days</legend>
        <div className="flex flex-wrap gap-1.5">
          {DAY_NAMES.map((name, i) => {
            const d = i + 1;
            return (
              <label
                key={name}
                className="flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-line px-2.5 text-sm has-[:checked]:border-action has-[:checked]:bg-action-soft"
              >
                <input
                  type="checkbox"
                  checked={days.includes(d)}
                  onChange={(e) =>
                    setDays((cur) => (e.target.checked ? [...cur, d] : cur.filter((x) => x !== d)))
                  }
                  className="accent-[var(--action)]"
                />
                {name}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <label htmlFor={`cutoff-${id}`} className="block text-sm font-semibold">
            Order by
          </label>
          <input
            id={`cutoff-${id}`}
            type="time"
            required
            value={cutoff}
            onChange={(e) => setCutoff(e.target.value)}
            className={inputClass}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={`start-${id}`} className="block text-sm font-semibold">
            Delivery from
          </label>
          <input
            id={`start-${id}`}
            type="time"
            required
            value={start}
            onChange={(e) => setStart(e.target.value)}
            className={inputClass}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={`end-${id}`} className="block text-sm font-semibold">
            Delivery until
          </label>
          <input
            id={`end-${id}`}
            type="time"
            required
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            className={inputClass}
          />
        </div>
      </div>
      <p className={"text-xs " + (gapOk ? "text-muted" : "font-semibold text-danger")}>
        Order-by time must be at least {gapMinutes} minutes before delivery starts.
      </p>

      <div className="space-y-1 sm:max-w-56">
        <label htmlFor={`min-${id}`} className="block text-sm font-semibold">
          Run minimum (₹)
        </label>
        <input
          id={`min-${id}`}
          inputMode="decimal"
          required
          value={minimum}
          onChange={(e) => setMinimum(e.target.value)}
          className={inputClass}
        />
      </div>

      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold">Pickup points</legend>
        <div className="flex flex-wrap gap-2">
          {dropPoints.map((p) => (
            <label
              key={p.id}
              className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-sm has-[:checked]:border-action has-[:checked]:bg-action-soft"
            >
              <input
                type="checkbox"
                checked={points.includes(p.id)}
                onChange={(e) =>
                  setPoints((cur) =>
                    e.target.checked ? [...cur, p.id] : cur.filter((x) => x !== p.id),
                  )
                }
                className="accent-[var(--action)]"
              />
              {p.name}
            </label>
          ))}
        </div>
      </fieldset>

      {schedule ? (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="size-4 accent-[var(--action)]"
          />
          Schedule is on (untick to stop new runs)
        </label>
      ) : null}

      {confirm ? (
        <div
          role="alertdialog"
          aria-label="Confirm schedule change"
          className="space-y-2 rounded-xl border border-line bg-surface p-3 text-sm"
        >
          <p>
            {confirm.runsUpdated} upcoming run{confirm.runsUpdated === 1 ? "" : "s"} without orders
            will change.
            {confirm.runsKept > 0
              ? ` ${confirm.runsKept} run${confirm.runsKept === 1 ? "" : "s"} that already ${confirm.runsKept === 1 ? "has" : "have"} orders will keep the old times and minimum.`
              : ""}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => save(true)}
              className="min-h-10 rounded-lg bg-action px-3 font-semibold text-action-foreground disabled:opacity-60"
            >
              {pending ? "Saving…" : "Save changes"}
            </button>
            <button
              type="button"
              onClick={() => setConfirm(null)}
              className="min-h-10 rounded-lg border border-line bg-white px-3 font-semibold"
            >
              Back
            </button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={pending}
            className="min-h-11 rounded-xl bg-action px-5 font-semibold text-action-foreground disabled:opacity-60"
          >
            {pending ? "Checking…" : schedule ? "Save schedule" : "Add schedule"}
          </button>
          <button
            type="button"
            onClick={() => onDone()}
            className="min-h-11 rounded-xl border border-line px-4 font-semibold"
          >
            Close
          </button>
        </div>
      )}
      {message ? <FormMessage status={message.status} message={message.text} /> : null}
    </form>
  );
}

function to12h(t: string) {
  const [h, m] = t.split(":").map(Number);
  const suffix = h! >= 12 ? "PM" : "AM";
  const h12 = h! % 12 === 0 ? 12 : h! % 12;
  return m ? `${h12}:${String(m).padStart(2, "0")} ${suffix}` : `${h12} ${suffix}`;
}

/** List of a shop's schedules with inline edit, plus "Add schedule". */
export function ScheduleEditor({
  sellerId,
  schedules,
  dropPoints,
  gapMinutes,
}: {
  sellerId: string;
  schedules: ScheduleView[];
  dropPoints: Point[];
  gapMinutes: number;
}) {
  const [open, setOpen] = useState<string | null>(schedules.length === 0 ? "new" : null);
  const [saved, setSaved] = useState<string | null>(null);
  const close = (message?: string) => {
    setOpen(null);
    if (message) setSaved(message);
  };
  const pointNames = (ids: string[]) => {
    const names = dropPoints.filter((p) => ids.includes(p.id)).map((p) => p.name);
    const off = ids.length - names.length;
    return [
      ...names,
      ...(off > 0 ? [`${off} switched-off point${off === 1 ? "" : "s"}`] : []),
    ].join(", ");
  };

  return (
    <div className="space-y-3">
      {saved ? <FormMessage status="success" message={saved} /> : null}
      {schedules.map((s) => (
        <section
          key={s.id}
          className="rounded-2xl border border-line bg-white p-4"
          aria-label="Delivery schedule"
        >
          {open === s.id ? (
            <ScheduleForm
              sellerId={sellerId}
              schedule={s}
              dropPoints={dropPoints}
              gapMinutes={gapMinutes}
              onDone={close}
            />
          ) : (
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="text-sm">
                <p className="text-base font-bold">
                  {describeDays(s.days)} · {to12h(s.start)}–{to12h(s.end)}
                  {!s.active ? (
                    <span className="ml-2 rounded-full bg-surface px-2 py-0.5 text-xs font-semibold text-muted">
                      Off
                    </span>
                  ) : null}
                </p>
                <p className="text-muted">
                  Order by {to12h(s.cutoff)} · minimum ₹
                  {(s.minimumPaise / 100).toLocaleString("en-IN")}
                </p>
                <p className="text-muted">{pointNames(s.dropPointIds)}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSaved(null);
                  setOpen(s.id);
                }}
                className="min-h-10 rounded-lg border border-line px-3 text-sm font-semibold"
              >
                Edit
              </button>
            </div>
          )}
        </section>
      ))}

      {open === "new" ? (
        <section
          className="rounded-2xl border border-line bg-white p-4"
          aria-label="New delivery schedule"
        >
          <ScheduleForm
            sellerId={sellerId}
            schedule={null}
            dropPoints={dropPoints}
            gapMinutes={gapMinutes}
            onDone={close}
          />
        </section>
      ) : (
        <button
          type="button"
          onClick={() => setOpen("new")}
          className="min-h-11 rounded-xl border border-dashed border-line px-4 text-sm font-semibold"
        >
          + Add schedule
        </button>
      )}
    </div>
  );
}
