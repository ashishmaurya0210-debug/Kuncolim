import { describe, expect, it } from "vitest";
import { modeFromPath } from "@/lib/mode";

describe("modeFromPath", () => {
  it("uses the Food Court theme only under /food", () => {
    expect(modeFromPath("/food")).toBe("food");
    expect(modeFromPath("/food/restaurants/crust-and-co")).toBe("food");
    expect(modeFromPath("/mart")).toBe("mart");
    expect(modeFromPath("/cart")).toBe("mart");
    expect(modeFromPath("/foodie")).toBe("mart");
  });
});
