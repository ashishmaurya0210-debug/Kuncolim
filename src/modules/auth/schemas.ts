import { z } from "zod";

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Enter a valid email address." }));

const password = z
  .string()
  .min(8, { error: "Use at least 8 characters." })
  .max(72, { error: "Use at most 72 characters." });

const fullName = z
  .string()
  .trim()
  .min(1, { error: "Enter your name." })
  .max(80, { error: "Use at most 80 characters." });

/** Indian mobile number: 10 digits starting 6–9. Spaces and +91 are stripped. */
export const phoneSchema = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, "").replace(/^(\+91|91)(?=\d{10}$)/, ""))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, { error: "Enter a 10-digit mobile number." }));

export const signUpSchema = z.object({ fullName, email, password });
export const signInSchema = z.object({
  email,
  password: z.string().min(1, { error: "Enter your password." }),
});
export const emailOnlySchema = z.object({ email });
export const newPasswordSchema = z
  .object({ password, confirm: z.string() })
  .refine((v) => v.password === v.confirm, {
    path: ["confirm"],
    error: "Passwords do not match.",
  });
export const profileSchema = z.object({
  fullName,
  phone: z.union([z.literal("").transform(() => null), phoneSchema]),
});

export type FieldErrors = Partial<Record<string, string>>;

/** First error message per field, for showing under inputs. */
export function fieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}
