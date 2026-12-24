import { describe, expect, it } from "vitest";
import {
  defaultSelection,
  formatDistance,
  martHomeDepartment,
  martHomePath,
  parseSort,
  sortProducts,
  sortRestaurants,
  unitPricePaise,
  validateSelection,
} from "@/modules/catalogue/logic";
import type { OptionGroup, Product, SellerSummary } from "@/modules/catalogue/types";
import { landingPath, workspaceFromPath } from "@/lib/workspace";
import { productFormSchema, rupeesToPaiseSchema, slugify } from "@/modules/seller/schemas";

const size: OptionGroup = {
  id: "g1",
  name: "Size",
  minSelect: 1,
  maxSelect: 1,
  values: [
    { id: "reg", name: "Regular", priceDeltaPaise: 0, isDefault: true },
    { id: "med", name: "Medium", priceDeltaPaise: 10000, isDefault: false },
  ],
};
const extras: OptionGroup = {
  id: "g2",
  name: "Extras",
  minSelect: 0,
  maxSelect: 2,
  values: [
    { id: "cheese", name: "Extra cheese", priceDeltaPaise: 4000, isDefault: false },
    { id: "olives", name: "Olives", priceDeltaPaise: 3000, isDefault: false },
  ],
};

describe("dish options", () => {
  it("prices a customised Margherita in paise", () => {
    expect(unitPricePaise(19900, [size, extras], ["reg"])).toBe(19900);
    expect(unitPricePaise(19900, [size, extras], ["med", "cheese"])).toBe(33900);
  });

  it("requires a size and limits extras", () => {
    expect(validateSelection([size, extras], [])).toBe("Choose a size.");
    expect(validateSelection([size, extras], ["reg", "med"])).toBe("Choose at most 1 for Size.");
    expect(validateSelection([size, extras], ["reg", "cheese", "olives"])).toBeNull();
  });

  it("starts from the default size", () => {
    expect(defaultSelection([size, extras])).toEqual(["reg"]);
  });
});

const p = (name: string, price: number, popular = false): Product => ({
  id: name,
  sellerId: "s",
  categoryId: null,
  name,
  description: null,
  packSize: null,
  pricePaise: price,
  diet: null,
  illustration: null,
  imageUrl: null,
  isPopular: popular,
  available: true,
  freeQty: null,
  hasOptions: false,
  tagSlugs: [],
});

describe("sorting", () => {
  const items = [p("Milk", 7200), p("Chips", 2000, true), p("Cookies", 2000)];
  it("sorts by price and name (brief §04)", () => {
    expect(sortProducts(items, "price-asc").map((x) => x.name)).toEqual([
      "Chips",
      "Cookies",
      "Milk",
    ]);
    expect(sortProducts(items, "price-desc")[0].name).toBe("Milk");
    expect(sortProducts(items, "name").map((x) => x.name)).toEqual(["Chips", "Cookies", "Milk"]);
    expect(sortProducts(items, "relevance")[0].name).toBe("Chips");
  });

  it("parses unknown sort values safely", () => {
    expect(parseSort("drop table")).toBe("relevance");
  });

  it("sorts restaurants by rating or distance (brief §05)", () => {
    const r = (name: string, rating: number | null, distanceM: number | null) =>
      ({ name, rating, distanceM }) as SellerSummary;
    const list = [
      r("Bun Street", 4.3, 900),
      r("Crust & Co.", 4.7, 1100),
      r("Zaika Kitchen", 4.5, 1300),
    ];
    expect(sortRestaurants(list, "rating")[0].name).toBe("Crust & Co.");
    expect(sortRestaurants(list, "distance")[0].name).toBe("Bun Street");
    expect(formatDistance(900)).toBe("900 m");
    expect(formatDistance(1100)).toBe("1.1 km");
  });
});

describe("workspaces", () => {
  it("lands on the workspace used last, else the main one", () => {
    expect(landingPath(["admin", "student"], "student")).toBe("/mart");
    expect(landingPath(["admin", "student"], null)).toBe("/admin");
    expect(landingPath(["seller"], "admin")).toBe("/seller");
    expect(landingPath(["student"], null)).toBe("/mart");
  });

  it("knows which pages are workspaces", () => {
    expect(workspaceFromPath("/seller/inventory")).toBe("seller");
    expect(workspaceFromPath("/admin")).toBe("admin");
    expect(workspaceFromPath("/sellers")).toBeNull();
    expect(workspaceFromPath("/mart/groceries")).toBeNull();
  });
});

describe("seller product form", () => {
  it("parses rupees into integer paise", () => {
    expect(rupeesToPaiseSchema.parse("20")).toBe(2000);
    expect(rupeesToPaiseSchema.parse("₹19.5")).toBe(1950);
    expect(rupeesToPaiseSchema.parse("1,250.99")).toBe(125099);
    expect(rupeesToPaiseSchema.safeParse("0").success).toBe(false);
    expect(rupeesToPaiseSchema.safeParse("19.999").success).toBe(false);
    expect(rupeesToPaiseSchema.safeParse("abc").success).toBe(false);
  });

  it("validates a whole item", () => {
    const ok = productFormSchema.safeParse({
      name: "Toned Milk",
      description: "",
      packSize: "1 L",
      price: "72",
      barcode: "8901000000011",
      categoryId: "",
      newCategory: "Dairy",
      diet: "",
      illustration: "🥛",
      imageUrl: "",
      isPopular: true,
      active: true,
      stockMode: "tracked",
      onHand: "10",
      isAvailable: true,
      tagIds: [],
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.price).toBe(7200);
      expect(ok.data.onHand).toBe(10);
      expect(ok.data.description).toBeNull();
      expect(ok.data.perishable).toBe(false);
    }
    const fresh = productFormSchema.safeParse({
      name: "Toned Milk",
      description: "",
      packSize: "1 L",
      price: "72",
      barcode: "",
      categoryId: "",
      newCategory: "",
      diet: "",
      illustration: "",
      imageUrl: "",
      isPopular: false,
      active: true,
      perishable: true,
      stockMode: "simple",
      onHand: "0",
      isAvailable: true,
      tagIds: [],
    });
    expect(fresh.success && fresh.data.perishable).toBe(true);
    const badBarcode = productFormSchema.safeParse({
      ...(ok.success ? {} : {}),
      name: "X Y",
      description: "",
      packSize: "",
      price: "1",
      barcode: "<script>",
      categoryId: "",
      newCategory: "",
      diet: "",
      illustration: "",
      imageUrl: "",
      isPopular: false,
      active: true,
      stockMode: "simple",
      onHand: "0",
      isAvailable: true,
      tagIds: [],
    });
    expect(badBarcode.success).toBe(false);
  });

  it("only accepts https photo URLs", () => {
    const base = {
      name: "Item A",
      description: "",
      packSize: "",
      price: "1",
      barcode: "",
      categoryId: "",
      newCategory: "",
      diet: "",
      illustration: "",
      isPopular: false,
      active: true,
      stockMode: "simple",
      onHand: "0",
      isAvailable: true,
      tagIds: [],
    };
    expect(productFormSchema.safeParse({ ...base, imageUrl: "javascript:alert(1)" }).success).toBe(
      false,
    );
    expect(
      productFormSchema.safeParse({ ...base, imageUrl: "https://x.supabase.co/a.png" }).success,
    ).toBe(true);
  });

  it("makes category slugs", () => {
    expect(slugify("Dairy & Eggs")).toBe("dairy-eggs");
    expect(slugify("!!!")).toBe("category");
  });
});

describe("Mart's opening department", () => {
  const seller = { id: "s1" } as never;
  const groceries = { slug: "groceries", seller };
  const fruit = { slug: "fruit", seller };
  const unassigned = { slug: "healthcare", seller: null };

  it("opens on the first department that has a seller", () => {
    expect(martHomeDepartment([unassigned, fruit, groceries])).toBe(fruit);
    expect(martHomePath([unassigned, fruit, groceries])).toBe("/mart/fruit");
  });

  it("falls back to the first department when none has a seller", () => {
    expect(martHomePath([unassigned, { slug: "stationery", seller: null }])).toBe(
      "/mart/healthcare",
    );
  });

  it("links to /mart when there are no departments yet", () => {
    expect(martHomeDepartment([])).toBeUndefined();
    expect(martHomePath([])).toBe("/mart");
  });
});
