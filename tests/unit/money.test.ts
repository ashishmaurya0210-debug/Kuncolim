import { describe, expect, it } from "vitest";
import { assertPaise, formatPaise, rupeesToPaise, sumPaise } from "@/lib/money";

describe("money", () => {
  it("converts rupees to integer paise without float drift", () => {
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
    expect(rupeesToPaise(19.99)).toBe(1999);
    expect(rupeesToPaise(2000)).toBe(200000);
  });

  it("formats paise as Indian rupees", () => {
    expect(formatPaise(50000)).toBe("₹500");
    expect(formatPaise(12345)).toBe("₹123.45");
    expect(formatPaise(10000000)).toBe("₹1,00,000");
  });

  it("sums paise", () => {
    expect(sumPaise([500, 1000, 1500])).toBe(3000);
    expect(sumPaise([])).toBe(0);
  });

  it("rejects non-integer paise", () => {
    expect(() => assertPaise(10.5)).toThrow(TypeError);
    expect(() => sumPaise([100, 0.5])).toThrow(TypeError);
  });
});
