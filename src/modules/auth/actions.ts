"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getPublicEnv } from "@/lib/env";
import { getSiteUrl } from "@/lib/site-url";
import { safeNextPath } from "@/lib/redirects";
import {
  emailOnlySchema,
  fieldErrors,
  newPasswordSchema,
  profileSchema,
  signInSchema,
  signUpSchema,
} from "./schemas";
import type { AppRole, FormState } from "./types";
import { landingPath, WORKSPACE_HOME } from "@/lib/workspace";

function text(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
}

export async function signUpAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { fullName: text(formData, "fullName"), email: text(formData, "email") };
  const parsed = signUpSchema.safeParse({ ...values, password: text(formData, "password") });
  if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error), values };

  const supabase = await createSupabaseServerClient();
  const { NEXT_PUBLIC_MARKET_SLUG: marketSlug } = getPublicEnv();

  const { data: allowed, error: checkError } = await supabase.rpc("is_student_email_allowed", {
    p_market_slug: marketSlug,
    p_email: parsed.data.email,
  });
  if (checkError) {
    console.error("Email domain check failed", checkError.code);
    return { status: "error", message: "Sign-up is unavailable right now. Try again.", values };
  }
  if (!allowed) {
    return {
      status: "error",
      fields: {
        email: "Use your NIT Goa student email address (like 24eee1007@nitgoa.ac.in) to sign up.",
      },
      values,
    };
  }

  const siteUrl = await getSiteUrl();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${siteUrl}/auth/callback?next=/mart`,
      data: { full_name: parsed.data.fullName },
    },
  });
  if (error) {
    console.error("Sign-up failed", error.code);
    const message =
      error.code === "weak_password"
        ? "Choose a stronger password."
        : error.code === "over_email_send_rate_limit"
          ? "Too many emails sent. Try again in a few minutes."
          : "Could not create your account. Try again.";
    return { status: "error", message, values };
  }

  // Same message whether or not the email already exists (no account enumeration).
  return {
    status: "success",
    message: `We sent a verification link to ${parsed.data.email}. Open it to finish signing up.`,
    values: { email: parsed.data.email },
  };
}

export async function signInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { email: text(formData, "email") };
  const parsed = signInSchema.safeParse({ ...values, password: text(formData, "password") });
  if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error), values };

  const supabase = await createSupabaseServerClient();
  const { data: signIn, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.code === "email_not_confirmed") {
      return {
        status: "error",
        message: "Verify your email first. Open the link we sent, or get a new one below.",
        values,
        code: "email_not_confirmed",
      };
    }
    return { status: "error", message: "Email or password is incorrect.", values };
  }

  revalidatePath("/", "layout");

  // A page the person was trying to open wins; otherwise reopen their last workspace.
  const requested = safeNextPath(formData.get("next"), "");
  if (requested) redirect(requested);

  const userId = signIn.user?.id;
  const [{ data: profile }, { data: roles }] = await Promise.all([
    supabase.from("profiles").select("market_id, last_workspace").eq("id", userId).maybeSingle(),
    supabase.from("market_roles").select("role, market_id").eq("user_id", userId),
  ]);
  const myRoles = (roles ?? [])
    .filter((r) => r.market_id === profile?.market_id)
    .map((r) => r.role as AppRole);
  redirect(landingPath(myRoles, (profile?.last_workspace as AppRole | null) ?? null));
}

/** Profile → Switch workspace (admins only hold more than one role). */
export async function switchWorkspaceAction(formData: FormData): Promise<void> {
  const workspace = formData.get("workspace");
  if (workspace !== "student" && workspace !== "seller" && workspace !== "admin") return;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("set_last_workspace", { p_workspace: workspace });
  if (error) redirect("/account?switch=failed");
  revalidatePath("/", "layout");
  redirect(WORKSPACE_HOME[workspace]);
}

/** "Didn't get the email?" on the sign-up confirmation screen. */
export async function resendVerificationAction(email: string): Promise<FormState> {
  const parsed = emailOnlySchema.safeParse({ email });
  if (!parsed.success) return { status: "error", message: "Enter a valid email address." };
  const supabase = await createSupabaseServerClient();
  const siteUrl = await getSiteUrl();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsed.data.email,
    options: { emailRedirectTo: `${siteUrl}/auth/callback?next=/mart` },
  });
  if (error) {
    console.error("Resend verification failed", error.code);
    return {
      status: "error",
      message:
        error.code === "over_email_send_rate_limit"
          ? "Please wait a minute before asking for another email."
          : "Could not resend the email. Try again shortly.",
    };
  }
  return { status: "success", message: "Sent again. Check your inbox and spam folder." };
}

export async function signOutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/mart");
}

export async function requestPasswordResetAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = { email: text(formData, "email") };
  const parsed = emailOnlySchema.safeParse(values);
  if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error), values };

  const supabase = await createSupabaseServerClient();
  const siteUrl = await getSiteUrl();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${siteUrl}/auth/callback?next=/reset-password`,
  });
  if (error) {
    // Supabase answers the same for known and unknown emails, so an error here is a
    // sending problem (email service, rate limit), not "no such account". Showing it
    // reveals nothing about which emails exist.
    console.error("Password reset request failed", error.code, error.status);
    return {
      status: "error",
      message:
        error.code === "over_email_send_rate_limit" || error.status === 429
          ? "Too many emails sent. Wait a few minutes and try again."
          : "We couldn't send the email right now. Try again in a few minutes.",
      values,
    };
  }

  // Same answer whether or not the account exists, so the form cannot reveal which emails exist.
  return {
    status: "success",
    message: "If an account exists for that email, a reset link is on its way.",
  };
}

export async function updatePasswordAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = newPasswordSchema.safeParse({
    password: text(formData, "password"),
    confirm: text(formData, "confirm"),
  });
  if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) {
    return { status: "error", message: "Your reset link has expired. Request a new one." };
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    const message =
      error.code === "same_password"
        ? "Choose a password you have not used before."
        : error.code === "weak_password"
          ? "Choose a stronger password."
          : "Could not update your password. Try again.";
    return { status: "error", message };
  }

  redirect("/account?updated=password");
}

export async function updateProfileAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = { fullName: text(formData, "fullName"), phone: text(formData, "phone") };
  const parsed = profileSchema.safeParse(values);
  if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error), values };

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (typeof userId !== "string") return { status: "error", message: "Sign in again." };

  const { error } = await supabase
    .from("profiles")
    .update({ full_name: parsed.data.fullName, phone: parsed.data.phone })
    .eq("id", userId);
  if (error) {
    console.error("Profile update failed", error.code);
    return { status: "error", message: "Could not save your details. Try again.", values };
  }

  revalidatePath("/", "layout");
  return { status: "success", message: "Saved.", values };
}
