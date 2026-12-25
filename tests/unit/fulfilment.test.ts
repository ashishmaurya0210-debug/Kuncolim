import { describe, expect, it } from "vitest";
import {
  DECISION_HELP,
  DECISION_LABELS,
  SETTING_GROUPS,
  decisionText,
  fallbackText,
  groupSellerRuns,
  minimumGap,
  historySummary,
  newestFirst,
  moveBlockedText,
  movePreviewText,
  unavailablePreviewText,
} from "@/modules/fulfilment/logic";
import {
  CANCEL_KIND_LABELS,
  cancelWarning,
  carriedOverLabel,
  decisionChoices,
  MARKET_SETTING_FIELDS,
  packingGroups,
  parseOptions,
  PILOT_NOTE,
  pickingList,
  pickupMessage,
  rescheduleReasonText,
  wholeNumberInRange,
} from "@/modules/fulfilment/logic";

describe("parseOptions", () => {
  it("reads a reschedule offer and the cancel kinds", () => {
    const o = parseOptions({
      cancel: { allowed: true, kind: "late" },
      cant_collect: {
        allowed: true,
        cancel_kind: "late",
        reschedule: {
          available: true,
          run_id: "r2",
          delivery_start_at: "2026-12-24T11:30:00Z",
          delivery_end_at: "2026-12-24T12:30:00Z",
        },
      },
      rescheduled: false,
      free_cancel_until: "2026-12-23T09:00:00Z",
      cutoff_at: "2026-12-23T09:30:00Z",
      delivery_end_at: "2026-12-23T12:30:00Z",
    });
    expect(o?.cancel).toEqual({ allowed: true, kind: "late" });
    expect(o?.cantCollect.reschedule).toMatchObject({ available: true, runId: "r2" });
    expect(o?.freeCancelUntil?.toISOString()).toBe("2026-12-23T09:00:00.000Z");
  });

  it("treats missing or unknown values as not allowed", () => {
    const o = parseOptions({ cancel: { allowed: false }, cant_collect: { allowed: false } });
    expect(o?.cancel).toEqual({ allowed: false, kind: null });
    expect(o?.cantCollect.reschedule).toEqual({ available: false, reason: null });
    expect(parseOptions(null)).toBeNull();
    expect(parseOptions({ cancel: { allowed: true, kind: "anything" } })?.cancel.kind).toBeNull();
  });

  it("keeps the reason a reschedule is not possible", () => {
    const o = parseOptions({
      cancel: { allowed: false },
      cant_collect: {
        allowed: true,
        cancel_kind: "after_reschedule",
        reschedule: { available: false, reason: "used" },
      },
      rescheduled: true,
    });
    expect(o?.rescheduled).toBe(true);
    expect(o?.cantCollect.reschedule).toEqual({ available: false, reason: "used" });
  });
});

describe("cancellation wording", () => {
  const ctx = { freeUntil: "2:30 PM", orderBy: "3 PM" };

  it("says free cancellations are free and touch no other shop", () => {
    expect(cancelWarning("free", ctx)).toContain("Free to cancel until 2:30 PM");
    expect(cancelWarning("free", ctx)).not.toContain(PILOT_NOTE);
  });

  it("states the record and the pilot note for every recorded kind", () => {
    for (const k of ["late", "after_order_by", "no_reschedule", "after_reschedule"] as const) {
      expect(cancelWarning(k, ctx)).toContain("recorded");
      expect(cancelWarning(k, ctx)).toContain(PILOT_NOTE);
    }
    expect(cancelWarning("late", ctx)).toContain("2:30 PM");
    expect(cancelWarning("after_order_by", ctx)).toContain("3 PM");
  });

  it("says a shop change is not counted against the student", () => {
    expect(cancelWarning("no_fault", ctx)).toContain("not counted against you");
    expect(CANCEL_KIND_LABELS.no_fault).toContain("not counted");
  });

  it("explains why a reschedule is not possible", () => {
    expect(rescheduleReasonText("used")).toContain("once");
    expect(rescheduleReasonText("perishable")).toContain("next day");
    expect(rescheduleReasonText(null)).toContain("no later delivery");
  });
});

describe("decisionChoices", () => {
  it("gives one tap when the run goes ahead", () => {
    expect(
      decisionChoices({ totalAtCutoffPaise: 120000, minimumPaise: 100000, mustGo: false }),
    ).toEqual(["pack"]);
    expect(
      decisionChoices({ totalAtCutoffPaise: 100000, minimumPaise: 100000, mustGo: false }),
    ).toEqual(["pack"]);
    expect(
      decisionChoices({ totalAtCutoffPaise: 1000, minimumPaise: 100000, mustGo: true }),
    ).toEqual(["pack"]);
  });

  it("lets the shop choose below the minimum", () => {
    expect(
      decisionChoices({ totalAtCutoffPaise: 50000, minimumPaise: 100000, mustGo: false }),
    ).toEqual(["deliver_anyway", "move"]);
  });
});

const order = (
  code: string,
  dropPointName: string,
  items: { name: string; qty: number; pack?: string; options?: string[] }[],
  status = "approved",
  codPaise = 1000,
) => ({
  code,
  status,
  dropPointName,
  carriedOver: null,
  codPaise,
  items: items.map((i) => ({
    name: i.name,
    packSize: i.pack ?? null,
    options: i.options ?? [],
    quantity: i.qty,
  })),
});

describe("packing", () => {
  const orders = [
    order("KN12-1", "Gate 2", [
      { name: "Milk", qty: 1, pack: "1 L" },
      { name: "Bread", qty: 2 },
    ]),
    order("KN3-1", "Gate 1", [{ name: "Milk", qty: 2, pack: "1 L" }]),
    order("KN10-1", "Gate 1", [{ name: "Milk", qty: 1, pack: "500 ml" }]),
    order("KN4-1", "Gate 1", [{ name: "Bread", qty: 5 }], "cancelled"),
  ];

  it("totals each item and variant over open orders only", () => {
    expect(pickingList(orders)).toEqual([
      { label: "Bread", detail: "", quantity: 2 },
      { label: "Milk", detail: "1 L", quantity: 3 },
      { label: "Milk", detail: "500 ml", quantity: 1 },
    ]);
  });

  it("groups open orders by pickup point in admin order, codes in number order", () => {
    const groups = packingGroups(orders, ["Gate 1", "Gate 2"]);
    expect(groups.map((g) => g.dropPointName)).toEqual(["Gate 1", "Gate 2"]);
    expect(groups[0]!.orders.map((o) => o.code)).toEqual(["KN3-1", "KN10-1"]);
    expect(groups[0]!.codPaise).toBe(2000);
  });

  it("labels carried-over orders", () => {
    expect(carriedOverLabel("moved")).toContain("Moved");
    expect(carriedOverLabel("rescheduled")).toContain("Rescheduled");
    expect(carriedOverLabel(null)).toBeNull();
  });
});

describe("pickupMessage", () => {
  it("counts down wrong tries and never mentions a PIN value", () => {
    expect(pickupMessage({ status: "wrong_pin", attemptsLeft: 1 }).text).toContain("1 try left");
    expect(pickupMessage({ status: "wrong_pin", attemptsLeft: 3 }).text).toContain("3 tries left");
    expect(pickupMessage({ status: "locked" }).tone).toBe("error");
  });

  it("stops handoffs of cancelled, moved and expired orders", () => {
    for (const status of ["cancelled", "rescheduled", "expired", "not_found", "closed"] as const) {
      expect(pickupMessage({ status }).tone).toBe("error");
    }
    expect(pickupMessage({ status: "not_arrived", dropPoint: "Gate 1" }).text).toContain("Gate 1");
    expect(pickupMessage({ status: "ok" }).tone).toBe("ok");
  });
});

describe("settings", () => {
  it("parses whole numbers within range only", () => {
    expect(wholeNumberInRange("45", 0, 240)).toBe(45);
    expect(wholeNumberInRange("0", 0, 30)).toBe(0);
    expect(wholeNumberInRange("31", 0, 30)).toBeNull();
    expect(wholeNumberInRange("1.5", 0, 7)).toBeNull();
    expect(wholeNumberInRange("", 0, 7)).toBeNull();
  });

  it("lists every admin-editable setting once", () => {
    const keys = MARKET_SETTING_FIELDS.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain("late_cancel_window_minutes");
    expect(keys).toContain("pickup_pin_max_attempts");
  });
});

describe("decision and out-of-stock wording", () => {
  it("uses singular forms for one order", () => {
    expect(decisionText("pack", 1)).toBe("Accept the order and pack it for this delivery.");
    expect(decisionText("pack", 3)).toBe("Accept all 3 orders and pack them for this delivery.");
    expect(decisionText("deliver_anyway", 1)).toMatch(
      /^Deliver the order even though .* It is accepted now/,
    );
    expect(movePreviewText({ moving: 1, cancelling: 1, targets: "Today 5–6 PM" })).toBe(
      "1 order that agreed to move goes to Today 5–6 PM with a new PIN. 1 order that didn’t agree (or was already moved once) is cancelled — not counted against the students.",
    );
    expect(movePreviewText({ moving: 2, cancelling: 0, targets: "Tomorrow 5–6 PM" })).toBe(
      "2 orders that agreed to move go to Tomorrow 5–6 PM with a new PIN.",
    );
    expect(moveBlockedText(1)).toContain(
      "1 order that agreed to move has no later delivery to its pickup point",
    );
    expect(moveBlockedText(2)).toContain(
      "2 orders that agreed to move have no later delivery to their pickup point",
    );
  });

  it("describes what out-of-stock does to open and accepted orders", () => {
    const one = unavailablePreviewText({
      name: "Milk",
      affected: 1,
      cancelCount: 1,
      protectedCount: 1,
    });
    expect(one.affected).toBe(
      "1 open order includes Milk. It will be removed from it at a revised price; 1 left empty will be cancelled (not counted against the student).",
    );
    expect(one.protected).toBe(
      "1 accepted order keeps Milk. If you can’t supply it, report it from the order.",
    );
    const many = unavailablePreviewText({
      name: "Milk",
      affected: 2,
      cancelCount: 0,
      protectedCount: 0,
    });
    expect(many.affected).toBe(
      "2 open orders include Milk. It will be removed from them at a revised price.",
    );
    expect(many.protected).toBeNull();
  });
});

describe("seller Orders page grouping", () => {
  const run = (id: string, status: string, runDate: string, orders: string[] = []) => ({
    id,
    status,
    runDate,
    suborders: orders.map((s) => ({ status: s })),
  });
  const today = "2026-12-24";

  it("shows only today and later; earlier days only count towards the History notice", () => {
    const g = groupSellerRuns(
      [
        run("yesterday-delivered-late", "confirmed", "2026-12-23", [
          "approved",
          "approved",
          "approved",
          "cancelled",
        ]),
        run("yesterday-undecided", "awaiting_decision", "2026-12-23", ["confirmed"]),
        run("test-1", "completed", today, ["cancelled", "collected"]),
        run("test-2", "moved", today, ["cancelled"]),
        run("today-to-decide", "awaiting_decision", today, ["confirmed"]),
        run("today-5pm", "open", today, ["confirmed", "cancelled"]),
        run("tomorrow", "open", "2026-12-25"),
        run("closed-unused", "completed", today),
      ],
      today,
    );
    expect(g.toDecide.map((r) => r.id)).toEqual(["today-to-decide"]);
    expect(g.upcoming.map((r) => r.id)).toEqual(["today-5pm", "tomorrow"]);
    expect(g.finished.map((r) => r.id)).toEqual(["test-1", "test-2"]);
    // 3 approved on 23 Dec + 1 never decided; cancelled orders don't count.
    expect(g.earlierNotCollected).toBe(4);
  });

  it("keeps today's confirmed delivery and ignores an earlier one with nothing left", () => {
    const g = groupSellerRuns(
      [
        run("today-confirmed", "confirmed", today, ["approved"]),
        run("old-all-cancelled", "confirmed", "2026-12-22", ["cancelled"]),
      ],
      today,
    );
    expect(g.upcoming.map((r) => r.id)).toEqual(["today-confirmed"]);
    expect(g.finished).toEqual([]);
    expect(g.earlierNotCollected).toBe(0);
  });
});

describe("newest orders first", () => {
  const at = (iso: string) => new Date(iso);
  it("puts the order that joined the delivery last at the top", () => {
    const sorted = newestFirst([
      { code: "KN100-1", arrivedAt: at("2026-12-24T05:00:00Z") },
      { code: "KN102-1", arrivedAt: at("2026-12-24T07:00:00Z") },
      // Placed earlier, but the shop moved it here last.
      { code: "KN090-2", arrivedAt: at("2026-12-24T08:00:00Z") },
      { code: "KN101-1", arrivedAt: at("2026-12-24T06:00:00Z") },
    ]);
    expect(sorted.map((o) => o.code)).toEqual(["KN090-2", "KN102-1", "KN101-1", "KN100-1"]);
  });

  it("breaks ties by the higher code (numeric, not alphabetical)", () => {
    const same = at("2026-12-24T05:00:00Z");
    const sorted = newestFirst([
      { code: "KN99-1", arrivedAt: same },
      { code: "KN100-1", arrivedAt: same },
    ]);
    expect(sorted.map((o) => o.code)).toEqual(["KN100-1", "KN99-1"]);
  });
});

describe("History summary", () => {
  const order = (status: string, codPaise = 0) => ({ status, codPaise });

  it("totals collected cash and counts each outcome", () => {
    const s = historySummary({
      status: "completed",
      suborders: [
        order("collected", 45000),
        order("collected", 12000),
        order("cancelled"),
        order("no_show", 9000),
      ],
    });
    expect(s).toEqual({
      outcome: "Completed",
      needsAdmin: false,
      counts: "2 collected · 1 no-show · 1 cancelled",
      cashPaise: 57000,
    });
  });

  it("flags orders that were never handed over, and deliveries never decided", () => {
    const late = historySummary({
      status: "confirmed",
      suborders: [order("approved", 110100), order("cancelled")],
    });
    expect(late.outcome).toBe("Not collected — the admin resolves it");
    expect(late.needsAdmin).toBe(true);
    expect(late.counts).toBe("1 not collected · 1 cancelled");
    expect(late.cashPaise).toBe(0);
    expect(
      historySummary({ status: "awaiting_decision", suborders: [order("confirmed")] }).outcome,
    ).toBe("Not decided — the admin resolves it");
    expect(historySummary({ status: "moved", suborders: [order("cancelled")] }).outcome).toBe(
      "Moved",
    );
  });
});

describe("dashboard wording (25 Dec update)", () => {
  it("states how far a delivery is from its minimum", () => {
    expect(minimumGap(87_000, 100_000)).toEqual({ reached: false, gapPaise: 13_000 });
    expect(minimumGap(110_100, 100_000)).toEqual({ reached: true, gapPaise: 0 });
    expect(minimumGap(100_000, 100_000)).toEqual({ reached: true, gapPaise: 0 });
  });

  it("puts the student's choice in plain words", () => {
    expect(fallbackText("move")).toBe("If the minimum isn’t reached: move to your next delivery");
    expect(fallbackText("cancel")).toBe("If the minimum isn’t reached: cancel");
  });

  it("explains every decision button", () => {
    for (const d of Object.keys(DECISION_LABELS)) {
      expect(DECISION_HELP[d as keyof typeof DECISION_HELP]).toMatch(/\.$/);
    }
  });

  it("shows every market setting under exactly one heading", () => {
    for (const f of MARKET_SETTING_FIELDS) {
      expect(SETTING_GROUPS).toContain(f.group);
    }
    expect(SETTING_GROUPS.every((g) => MARKET_SETTING_FIELDS.some((f) => f.group === g))).toBe(
      true,
    );
  });
});
