import { z } from "zod";

/** "₹19.50" / "19.5" / "20" → 1950 paise. Rejects more than 2 decimals. */
export const rupeesToPaiseSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/^₹\s*/, "").replace(/,/g, ""))
  .pipe(z.string().regex(/^\d{1,6}(\.\d{1,2})?$/, { error: "Enter a price like 20 or 19.50." }))
  .transform((v) => {
    const [whole, frac = ""] = v.split(".");
    return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  })
  .pipe(z.number().int().min(1, { error: "Price must be more than ₹0." }).max(10_000_000));

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { error: `Use at most ${max} characters.` })
    .transform((v) => (v === "" ? null : v));

export const productFormSchema = z.object({
  name: z.string().trim().min(2, { error: "Enter a product name." }).max(80),
  description: optionalText(300),
  packSize: optionalText(30),
  price: rupeesToPaiseSchema,
  barcode: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .pipe(
      z
        .string()
        .regex(/^[0-9A-Za-z-]{4,32}$/, { error: "Barcode looks wrong. Scan it again." })
        .nullable(),
    ),
  categoryId: z.union([z.uuid(), z.literal("").transform(() => null)]),
  newCategory: optionalText(40),
  diet: z.union([z.enum(["veg", "non_veg", "egg"]), z.literal("").transform(() => null)]),
  illustration: optionalText(16),
  imageUrl: z.union([z.url({ protocol: /^https$/ }), z.literal("").transform(() => null)]),
  isPopular: z.boolean(),
  active: z.boolean(),
  perishable: z.boolean().default(false),
  stockMode: z.enum(["tracked", "simple"]),
  onHand: z.coerce.number().int().min(0, { error: "Quantity can't be negative." }).max(100_000),
  isAvailable: z.boolean(),
  tagIds: z.array(z.uuid()).max(10),
});

export type ProductFormInput = z.infer<typeof productFormSchema>;

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "category"
  );
}
