import { describe, expect, it } from "vitest";
import {
  describeDays,
  minimumRupeesSchema,
  minutesBetween,
  scheduleInputSchema,
} from "@/modules/schedules/schemas";

const base = {
  scheduleId: null,
  sellerId: "a0000000-0000-4000-8000-000000000001",
  days: [1, 2, 3],
  cutoff: "15:00",
  start: "17:00",
  end: "18:00",
  minimum: "1,000",
  dropPointIds: ["a0000000-0000-4000-8000-000000000002"],
  active: true,
  confirm: false,
};

describe("schedule form", () => {
  it("accepts a valid schedule and converts the minimum to paise", () => {
    const r = scheduleInputSchema.parse(base);
    expect(r.minimum).toBe(100000);
  });
  it("allows a ₹0 minimum", () => {
    expect(minimumRupeesSchema.parse("0")).toBe(0);
  });
  it("rejects delivery ending before it starts", () => {
    expect(scheduleInputSchema.safeParse({ ...base, end: "16:00" }).success).toBe(false);
  });
  it("rejects order-by after delivery starts", () => {
    expect(scheduleInputSchema.safeParse({ ...base, cutoff: "17:30" }).success).toBe(false);
  });
  it("needs a day and a pickup point", () => {
    expect(scheduleInputSchema.safeParse({ ...base, days: [] }).success).toBe(false);
    expect(scheduleInputSchema.safeParse({ ...base, dropPointIds: [] }).success).toBe(false);
  });
  it("measures the order-by gap", () => {
    expect(minutesBetween("15:00", "17:00")).toBe(120);
    expect(minutesBetween("16:45", "17:00")).toBe(15);
  });
});

describe("describeDays", () => {
  it("names common patterns", () => {
    expect(describeDays([1, 2, 3, 4, 5, 6, 7])).toBe("Daily");
    expect(describeDays([1, 2, 3, 4, 5, 6])).toBe("Mon–Sat");
    expect(describeDays([1, 3, 5])).toBe("Mon, Wed, Fri");
  });
});
