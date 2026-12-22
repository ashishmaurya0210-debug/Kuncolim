import { z } from "zod";

const optional = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, { error: `${label} must be ${max} characters or fewer.` })
    .transform((v) => v || null);

/** A date-time typed in the admin form, read as India time (Asia/Kolkata, UTC+05:30). */
const istDateTime = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (!v) return null;
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) {
      ctx.addIssue({ code: "custom", message: "Enter a valid date and time." });
      return z.NEVER;
    }
    return new Date(`${v}:00+05:30`).toISOString();
  });

/** Internal paths only ("/mart/fruit"), so an ad can never send students off-site. */
export const AD_LINK_PATTERN = /^\/(?!\/)[A-Za-z0-9/_?=&%.-]*$/;

export const adSchema = z
  .object({
    placement: z.enum(["mart", "food"], { error: "Choose where the ad appears." }),
    title: z.string().trim().min(2, { error: "Enter a title." }).max(60),
    subtitle: optional(120, "The line under the title"),
    ctaLabel: optional(24, "The button text").refine((v) => v === null || v.length >= 2, {
      error: "Button text needs at least 2 characters.",
    }),
    linkPath: optional(200, "The link").refine((v) => v === null || AD_LINK_PATTERN.test(v), {
      error: "Use a Kuncolim page such as /mart/fruit or /food/crust-and-co.",
    }),
    startsAt: istDateTime,
    endsAt: istDateTime,
    active: z.boolean(),
  })
  .refine((a) => !a.startsAt || !a.endsAt || a.endsAt > a.startsAt, {
    path: ["endsAt"],
    error: "The end must be after the start.",
  })
  .refine((a) => !a.ctaLabel || a.linkPath, {
    path: ["linkPath"],
    error: "Add a link for the button.",
  });

export const AD_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const AD_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
