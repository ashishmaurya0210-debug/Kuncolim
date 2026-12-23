import { describe, expect, it } from "vitest";
import { defaultChoice, friendlyOrderError, pointForRun } from "@/modules/orders/logic";
import type { OpenRun } from "@/modules/runs/types";

const NOW = new Date("2026-12-23T04:30:00Z");

function run(id: string, cutoffIso: string, gates: string[]): OpenRun {
  const cutoffAt = new Date(cutoffIso);
  return {
    id,
    sellerId: "s",
    cutoffAt,
    deliveryStartAt: new Date(cutoffAt.getTime() + 2 * 3600_000),
    deliveryEndAt: new Date(cutoffAt.getTime() + 3 * 3600_000),
    minimumPaise: 0,
    confirmedPaise: 0,
    dropPointIds: gates,
  };
}

const past = run("past", "2026-12-23T03:00:00Z", ["g1", "g2"]);
const today = run("today", "2026-12-23T09:30:00Z", ["g1"]);
const tomorrow = run("tomorrow", "2026-12-24T09:30:00Z", ["g1", "g2"]);

describe("defaultChoice", () => {
  it("picks the next open run and the shopper's gate", () => {
    expect(defaultChoice([tomorrow, today, past], "g1", NOW)).toEqual({
      runId: "today",
      dropPointId: "g1",
    });
  });

  it("prefers a run that serves the shopper's gate", () => {
    expect(defaultChoice([today, tomorrow], "g2", NOW)).toEqual({
      runId: "tomorrow",
      dropPointId: "g2",
    });
  });

  it("falls back to the earliest run and its first gate", () => {
    expect(defaultChoice([today, tomorrow], "g9", NOW)).toEqual({
      runId: "today",
      dropPointId: "g1",
    });
  });

  it("returns nothing when no run is open", () => {
    expect(defaultChoice([past], "g1", NOW)).toEqual({ runId: null, dropPointId: null });
  });
});

describe("pointForRun", () => {
  it("keeps the current gate when served", () => {
    expect(pointForRun(tomorrow, "g2")).toBe("g2");
  });
  it("switches to the run's first gate otherwise", () => {
    expect(pointForRun(today, "g2")).toBe("g1");
  });
});

describe("friendlyOrderError", () => {
  it("passes through business messages", () => {
    expect(friendlyOrderError("Only 1 left of Biscuits. Update your cart.", "P0001")).toBe(
      "Only 1 left of Biscuits. Update your cart.",
    );
  });
  it("hides unexpected errors", () => {
    expect(friendlyOrderError('relation "x" does not exist', "42P01")).toMatch(
      /Something went wrong/,
    );
  });
  it("explains the student workspace", () => {
    expect(friendlyOrderError("Only students can place orders", "42501")).toMatch(
      /student workspace/,
    );
  });
});

describe("receiptLines", () => {
  const data = {
    orderNumber: 105,
    code: "KN105-1",
    status: "confirmed" as const,
    shopName: "Kirana Store",
    dropPointName: "Hostel Gate 1",
    deliveryStartAt: "2026-12-23T11:30:00Z",
    deliveryEndAt: "2026-12-23T12:30:00Z",
    cutoffAt: "2026-12-23T09:30:00Z",
    placedAt: "2026-12-23T05:00:00Z",
    items: [{ name: "Glucose Biscuits", quantity: 3, lineTotalPaise: 3000 }],
    netPaise: 3000,
    advancePaise: 0,
    codPaise: 3000,
  };

  it("has the code, slot, items and amounts", async () => {
    const { receiptLines } = await import("@/modules/orders/receipt");
    const text = receiptLines(data)
      .map((l) => `${l.text} ${l.right ?? ""}`)
      .join("\n");
    expect(text).toContain("KN105-1");
    expect(text).toContain("Hostel Gate 1");
    expect(text).toContain("5–6 PM");
    expect(text).toContain("3 × Glucose Biscuits");
    expect(text).toContain("Due at pickup (cash) ₹30");
  });

  it("never contains a PIN, even if one is passed in", async () => {
    const { receiptLines } = await import("@/modules/orders/receipt");
    const withPin = { ...data, pin: "4821" } as typeof data;
    const text = receiptLines(withPin)
      .map((l) => `${l.text} ${l.right ?? ""}`)
      .join("\n");
    expect(text).not.toContain("4821");
    expect(text).not.toMatch(/PIN[:\s]+\d{4}/);
  });
});
