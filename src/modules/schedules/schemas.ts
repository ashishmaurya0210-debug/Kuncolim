import { z } from "zod";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Enter a time." });

/** "1,000" / "₹500" / "0" → paise. A run minimum may be ₹0. */
export const minimumRupeesSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/^₹\s*/, "").replace(/,/g, ""))
  .pipe(z.string().regex(/^\d{1,6}(\.\d{1,2})?$/, { error: "Enter an amount like 500." }))
  .transform((v) => {
    const [whole, frac = ""] = v.split(".");
    return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  })
  .pipe(z.number().int().min(0).max(100_000_000));

export const scheduleInputSchema = z
  .object({
    scheduleId: z.uuid().nullable(),
    sellerId: z.uuid(),
    days: z.array(z.number().int().min(1).max(7)).min(1, { error: "Choose at least one day." }),
    cutoff: time,
    start: time,
    end: time,
    minimum: minimumRupeesSchema,
    dropPointIds: z.array(z.uuid()).min(1, { error: "Choose at least one pickup point." }),
    active: z.boolean(),
    confirm: z.boolean(),
  })
  .refine((v) => v.end > v.start, { error: "Delivery must end after it starts.", path: ["end"] })
  .refine((v) => v.cutoff < v.start, {
    error: "Order-by time must be before delivery starts.",
    path: ["cutoff"],
  });

export type ScheduleInput = z.input<typeof scheduleInputSchema>;

/** Minutes between two "HH:MM" times (b − a). */
export function minutesBetween(a: string, b: string): number {
  const [ah, am] = a.split(":").map(Number);
  const [bh, bm] = b.split(":").map(Number);
  return bh! * 60 + bm! - (ah! * 60 + am!);
}

export const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** [1..7] (ISO, 1 = Monday) → "Daily", "Mon–Sat", "Mon, Wed, Fri". */
export function describeDays(days: readonly number[]): string {
  const d = [...new Set(days)].sort((a, b) => a - b);
  if (d.length === 7) return "Daily";
  const consecutive = d.every((x, i) => i === 0 || x === d[i - 1]! + 1);
  if (consecutive && d.length >= 3)
    return `${DAY_NAMES[d[0]! - 1]}–${DAY_NAMES[d[d.length - 1]! - 1]}`;
  return d.map((x) => DAY_NAMES[x - 1]).join(", ");
}
