import { describe, expect, it } from "vitest";
import { AD_LINK_PATTERN, adSchema } from "@/modules/ads/schemas";

const base = {
  placement: "mart",
  title: "Mango season",
  subtitle: "",
  ctaLabel: "",
  linkPath: "",
  startsAt: "",
  endsAt: "",
  active: true,
};

describe("ad links", () => {
  it("accepts Kuncolim pages only", () => {
    expect(AD_LINK_PATTERN.test("/mart/fruit")).toBe(true);
    expect(AD_LINK_PATTERN.test("/food/crust-and-co?tag=pizza")).toBe(true);
    expect(AD_LINK_PATTERN.test("https://evil.example")).toBe(false);
    expect(AD_LINK_PATTERN.test("//evil.example")).toBe(false);
    expect(AD_LINK_PATTERN.test("javascript:alert(1)")).toBe(false);
    expect(AD_LINK_PATTERN.test("/mart/<script>")).toBe(false);
  });
});

describe("adSchema", () => {
  it("turns empty optional fields into null", () => {
    const r = adSchema.parse(base);
    expect(r).toMatchObject({ subtitle: null, ctaLabel: null, linkPath: null, startsAt: null });
  });

  it("reads dates as India time", () => {
    const r = adSchema.parse({ ...base, startsAt: "2026-12-23T09:30" });
    expect(r.startsAt).toBe("2026-12-23T04:00:00.000Z");
  });

  it("refuses an end before the start", () => {
    const r = adSchema.safeParse({
      ...base,
      startsAt: "2026-12-23T10:00",
      endsAt: "2026-12-23T09:00",
    });
    expect(r.success).toBe(false);
  });

  it("needs a link when there is a button", () => {
    expect(adSchema.safeParse({ ...base, ctaLabel: "Shop fruit" }).success).toBe(false);
    expect(
      adSchema.safeParse({ ...base, ctaLabel: "Shop fruit", linkPath: "/mart/fruit" }).success,
    ).toBe(true);
  });

  it("refuses an off-site link", () => {
    expect(adSchema.safeParse({ ...base, linkPath: "https://evil.example" }).success).toBe(false);
  });
});
