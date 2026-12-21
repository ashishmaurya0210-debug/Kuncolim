import { describe, expect, it } from "vitest";
import { isProtectedPath, loginPathFor, safeNextPath } from "@/lib/redirects";
import {
  newPasswordSchema,
  phoneSchema,
  profileSchema,
  signUpSchema,
} from "@/modules/auth/schemas";
import { initialsOf } from "@/modules/auth/types";

describe("safeNextPath", () => {
  it("keeps on-site paths", () => {
    expect(safeNextPath("/orders/KN330-1")).toBe("/orders/KN330-1");
    expect(safeNextPath("/seller?tab=runs")).toBe("/seller?tab=runs");
  });

  it("blocks open redirects and auth loops", () => {
    for (const bad of [
      "//evil.test",
      "https://evil.test",
      "/\\evil.test",
      "evil",
      "/auth/callback",
      null,
      5,
    ]) {
      expect(safeNextPath(bad)).toBe("/mart");
    }
  });

  it("builds a login link that returns to the page", () => {
    expect(loginPathFor("/orders?x=1")).toBe("/login?next=%2Forders%3Fx%3D1");
  });
});

describe("isProtectedPath", () => {
  it("protects account, orders, checkout, seller and admin", () => {
    for (const p of ["/account", "/orders/1", "/checkout", "/seller", "/admin/audit"]) {
      expect(isProtectedPath(p)).toBe(true);
    }
  });

  it("leaves shopping pages public", () => {
    for (const p of ["/mart", "/food", "/cart", "/login", "/sellers-info", "/administrator"]) {
      expect(isProtectedPath(p)).toBe(false);
    }
  });
});

describe("auth schemas", () => {
  it("normalises email and requires 8+ character passwords", () => {
    const ok = signUpSchema.safeParse({
      fullName: " Asha ",
      email: " Asha@NITGoa.ac.in ",
      password: "longenough",
    });
    expect(ok.success && ok.data.email).toBe("asha@nitgoa.ac.in");
    expect(ok.success && ok.data.fullName).toBe("Asha");
    expect(
      signUpSchema.safeParse({ fullName: "A", email: "a@b.in", password: "short" }).success,
    ).toBe(false);
  });

  it("accepts Indian mobile numbers in common formats", () => {
    expect(phoneSchema.parse("98765 43210")).toBe("9876543210");
    expect(phoneSchema.parse("+91 9876543210")).toBe("9876543210");
    expect(phoneSchema.safeParse("1234567890").success).toBe(false);
    expect(phoneSchema.safeParse("98765").success).toBe(false);
  });

  it("allows clearing the phone number", () => {
    expect(profileSchema.parse({ fullName: "Asha", phone: "" }).phone).toBeNull();
  });

  it("requires matching passwords", () => {
    expect(newPasswordSchema.safeParse({ password: "abcdefgh", confirm: "abcdefgx" }).success).toBe(
      false,
    );
    expect(newPasswordSchema.safeParse({ password: "abcdefgh", confirm: "abcdefgh" }).success).toBe(
      true,
    );
  });
});

describe("initialsOf", () => {
  it("uses the name, else the email", () => {
    expect(initialsOf({ fullName: "Asha Kamat", email: "x@y.in" })).toBe("AK");
    expect(initialsOf({ fullName: null, email: "ravi.naik@nitgoa.ac.in" })).toBe("RN");
    expect(initialsOf({ fullName: "Ravi", email: "x@y.in" })).toBe("RA");
  });
});
