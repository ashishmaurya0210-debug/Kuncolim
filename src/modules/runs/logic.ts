import { DEFAULT_TIMEZONE } from "@/lib/time";
import type { DeliverySlot, OpenRun, RunSummary } from "./types";

type Parts = { hour: number; minute: number; pm: boolean };

function clockParts(date: Date, timeZone: string): Parts {
  const parts = new Intl.DateTimeFormat("en-GB", {
    hour: "numeric",
    minute: "numeric",
    hour12: false,
    timeZone,
  }).formatToParts(date);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return { hour: h, minute: m, pm: h >= 12 };
}

function clock({ hour, minute }: Parts): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return minute === 0 ? String(h12) : `${h12}:${String(minute).padStart(2, "0")}`;
}

/** "3 PM", "11:30 AM" in the market's timezone. */
export function formatClock(date: Date, timeZone: string = DEFAULT_TIMEZONE): string {
  const p = clockParts(date, timeZone);
  return `${clock(p)} ${p.pm ? "PM" : "AM"}`;
}

/** "5–6 PM", "11:30 AM–1 PM" in the market's timezone. */
export function formatWindow(start: Date, end: Date, timeZone: string = DEFAULT_TIMEZONE): string {
  const a = clockParts(start, timeZone);
  const b = clockParts(end, timeZone);
  const suffixB = b.pm ? "PM" : "AM";
  if (a.pm === b.pm) return `${clock(a)}–${clock(b)} ${suffixB}`;
  return `${clock(a)} ${a.pm ? "PM" : "AM"}–${clock(b)} ${suffixB}`;
}

/** Calendar date (YYYY-MM-DD) of an instant in the market's timezone. */
export function localDate(date: Date, timeZone: string = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  }).format(date);
}

/** A calendar date ("YYYY-MM-DD") moved by whole days. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "" for today, "Tomorrow", or "Fri, 25 Dec", relative to `now`. */
export function dayLabel(date: Date, now: Date, timeZone: string = DEFAULT_TIMEZONE): string {
  const d = localDate(date, timeZone);
  if (d === localDate(now, timeZone)) return "";
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  if (d === localDate(tomorrow, timeZone)) return "Tomorrow";
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone,
  }).format(date);
}

function withDay(day: string, text: string): string {
  return day ? `${day} ${text}` : text;
}

/** Label for a slot choice: "Today 5–6 PM · order by 3 PM". */
export function slotLabel(run: OpenRun, now: Date, timeZone: string = DEFAULT_TIMEZONE): string {
  const day = dayLabel(run.deliveryStartAt, now, timeZone) || "Today";
  const cutoffDay = dayLabel(run.cutoffAt, now, timeZone);
  const sameDay = cutoffDay === dayLabel(run.deliveryStartAt, now, timeZone);
  const by = formatClock(run.cutoffAt, timeZone);
  return `${day} ${formatWindow(run.deliveryStartAt, run.deliveryEndAt, timeZone)} · order by ${
    sameDay ? by : withDay(cutoffDay || "today", by)
  }`;
}

/**
 * The run a shop card shows: the earliest open run (cutoff still ahead) that serves the
 * shopper's pickup point; if none serves it, the earliest open run.
 */
export function pickNextRun(
  runs: readonly OpenRun[],
  dropPointId: string | null,
  now: Date,
): OpenRun | null {
  const open = runs
    .filter((r) => r.cutoffAt.getTime() > now.getTime())
    .sort((a, b) => a.cutoffAt.getTime() - b.cutoffAt.getTime());
  if (dropPointId) {
    const served = open.find((r) => r.dropPointIds.includes(dropPointId));
    if (served) return served;
  }
  return open[0] ?? null;
}

export function toRunSummary(
  run: OpenRun,
  now: Date,
  timeZone: string = DEFAULT_TIMEZONE,
): RunSummary {
  const day = dayLabel(run.deliveryStartAt, now, timeZone);
  return {
    dropWindowLabel: withDay(day, formatWindow(run.deliveryStartAt, run.deliveryEndAt, timeZone)),
    orderByLabel: withDay(
      dayLabel(run.cutoffAt, now, timeZone),
      formatClock(run.cutoffAt, timeZone),
    ),
    totalPaise: run.confirmedPaise,
    minimumPaise: run.minimumPaise,
  };
}

/**
 * The deliveries the Mart delivery card lists: open runs (order-by still ahead) that serve the
 * shopper's pickup point, soonest order-by first, at most `limit`. With no pickup point chosen,
 * every open run is listed.
 */
export function deliverySlots(
  runs: readonly OpenRun[],
  dropPointId: string | null,
  now: Date,
  timeZone: string = DEFAULT_TIMEZONE,
  limit = 4,
): DeliverySlot[] {
  return runs
    .filter((r) => r.cutoffAt.getTime() > now.getTime())
    .filter((r) => !dropPointId || r.dropPointIds.includes(dropPointId))
    .sort((a, b) => a.cutoffAt.getTime() - b.cutoffAt.getTime())
    .slice(0, limit)
    .map((r) => {
      const deliveryDay = dayLabel(r.deliveryStartAt, now, timeZone);
      const cutoffDay = dayLabel(r.cutoffAt, now, timeZone);
      const by = formatClock(r.cutoffAt, timeZone);
      return {
        id: r.id,
        dayLabel: deliveryDay || "Today",
        windowLabel: formatWindow(r.deliveryStartAt, r.deliveryEndAt, timeZone),
        orderByLabel: cutoffDay === deliveryDay ? by : withDay(cutoffDay || "today", by),
        totalPaise: r.confirmedPaise,
        minimumPaise: r.minimumPaise,
      };
    });
}
