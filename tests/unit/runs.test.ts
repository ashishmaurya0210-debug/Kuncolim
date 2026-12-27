import { describe, expect, it } from "vitest";
import {
  addDays,
  dayLabel,
  deliverySlots,
  formatClock,
  formatWindow,
  pickNextRun,
  slotLabel,
  toRunSummary,
} from "@/modules/runs/logic";
import type { OpenRun } from "@/modules/runs/types";

// 23 Dec 2026, 10:00 IST = 04:30 UTC
const NOW = new Date("2026-12-23T04:30:00Z");
const ist = (iso: string) => new Date(`${iso}+05:30`);

function run(
  id: string,
  day: string,
  cutoff: string,
  start: string,
  end: string,
  gates: string[],
): OpenRun {
  return {
    id,
    sellerId: "s1",
    cutoffAt: ist(`${day}T${cutoff}:00`),
    deliveryStartAt: ist(`${day}T${start}:00`),
    deliveryEndAt: ist(`${day}T${end}:00`),
    minimumPaise: 100000,
    confirmedPaise: 25000,
    dropPointIds: gates,
  };
}

describe("run labels (Asia/Kolkata)", () => {
  it("formats clock times without :00", () => {
    expect(formatClock(ist("2026-12-23T15:00:00"))).toBe("3 PM");
    expect(formatClock(ist("2026-12-23T11:30:00"))).toBe("11:30 AM");
    expect(formatClock(ist("2026-12-23T00:00:00"))).toBe("12 AM");
  });

  it("formats windows with one suffix when both ends share it", () => {
    expect(formatWindow(ist("2026-12-23T17:00:00"), ist("2026-12-23T18:00:00"))).toBe("5–6 PM");
    expect(formatWindow(ist("2026-12-23T11:30:00"), ist("2026-12-23T13:00:00"))).toBe(
      "11:30 AM–1 PM",
    );
  });

  it("labels days relative to now", () => {
    expect(dayLabel(ist("2026-12-23T17:00:00"), NOW)).toBe("");
    expect(dayLabel(ist("2026-12-24T17:00:00"), NOW)).toBe("Tomorrow");
    expect(dayLabel(ist("2026-12-25T17:00:00"), NOW)).toMatch(/Fri.*25.*Dec/);
  });

  it("builds a slot label", () => {
    const r = run("a", "2026-12-24", "15:00", "17:00", "18:00", []);
    expect(slotLabel(r, NOW)).toBe("Tomorrow 5–6 PM · order by 3 PM");
    const t = run("b", "2026-12-23", "15:00", "17:00", "18:00", []);
    expect(slotLabel(t, NOW)).toBe("Today 5–6 PM · order by 3 PM");
  });
});

describe("pickNextRun", () => {
  const today = run("today", "2026-12-23", "15:00", "17:00", "18:00", ["g1"]);
  const tomorrow = run("tomorrow", "2026-12-24", "15:00", "17:00", "18:00", ["g1", "g2"]);
  const closed = run("closed", "2026-12-23", "09:00", "11:00", "12:00", ["g1", "g2"]);

  it("skips runs whose cutoff has passed", () => {
    expect(pickNextRun([closed, tomorrow, today], null, NOW)?.id).toBe("today");
  });

  it("prefers the earliest run serving the chosen gate", () => {
    expect(pickNextRun([today, tomorrow], "g2", NOW)?.id).toBe("tomorrow");
  });

  it("falls back to the earliest run when none serves the gate", () => {
    expect(pickNextRun([today, tomorrow], "g9", NOW)?.id).toBe("today");
  });

  it("returns null with no open runs", () => {
    expect(pickNextRun([closed], null, NOW)).toBeNull();
  });

  it("summarises for the shop card", () => {
    expect(toRunSummary(tomorrow, NOW)).toEqual({
      dropWindowLabel: "Tomorrow 5–6 PM",
      orderByLabel: "Tomorrow 3 PM",
      totalPaise: 25000,
      minimumPaise: 100000,
    });
  });
});

describe("addDays", () => {
  it("moves a calendar date across months and years", () => {
    expect(addDays("2026-12-24", -7)).toBe("2026-12-17");
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("deliverySlots (Mart delivery card)", () => {
  const today = run("today", "2026-12-23", "15:00", "17:00", "18:00", ["g1", "g2"]);
  const gate2 = run("gate2", "2026-12-23", "16:00", "18:00", "19:00", ["g2"]);
  const tomorrow = run("tomorrow", "2026-12-24", "15:00", "17:00", "18:00", ["g1"]);
  const later = run("later", "2026-12-25", "11:00", "13:00", "14:00", ["g1"]);
  const closed = run("closed", "2026-12-23", "09:00", "11:00", "12:00", ["g1"]);

  it("lists open deliveries for the pickup point, soonest order-by first", () => {
    const slots = deliverySlots([later, tomorrow, closed, gate2, today], "g1", NOW);
    expect(slots.map((s) => s.id)).toEqual(["today", "tomorrow", "later"]);
  });

  it("lists every open delivery when no pickup point is chosen, at most four", () => {
    const extra = run("extra", "2026-12-25", "15:00", "17:00", "18:00", ["g2"]);
    const slots = deliverySlots([extra, later, tomorrow, gate2, today], null, NOW);
    expect(slots.map((s) => s.id)).toEqual(["today", "gate2", "tomorrow", "later"]);
  });

  it("labels the day, the window, the order-by time and the totals", () => {
    const [first, second, third] = deliverySlots([today, tomorrow, later], "g1", NOW);
    expect(first).toEqual({
      id: "today",
      dayLabel: "Today",
      windowLabel: "5–6 PM",
      orderByLabel: "3 PM",
      totalPaise: 25000,
      minimumPaise: 100000,
    });
    expect(second.dayLabel).toBe("Tomorrow");
    expect(third.dayLabel).toBe("Fri, 25 Dec");
    expect(third.windowLabel).toBe("1–2 PM");
  });

  it("names the day when ordering closes on another day than the delivery", () => {
    const early: OpenRun = {
      ...run("early", "2026-12-24", "08:00", "08:00", "09:00", ["g1"]),
      cutoffAt: ist("2026-12-23T22:00:00"),
    };
    expect(deliverySlots([early], "g1", NOW)[0].orderByLabel).toBe("today 10 PM");
  });

  it("is empty when nothing serves the pickup point", () => {
    expect(deliverySlots([gate2], "g1", NOW)).toEqual([]);
  });
});
