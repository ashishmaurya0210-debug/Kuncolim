"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signInAction } from "@/modules/auth/actions";
import { initialFormState } from "@/modules/auth/types";
import { Field, FormMessage, SubmitButton } from "@/components/form";
import { PasswordField } from "@/components/password-field";
import { ResendConfirmation } from "./resend-confirmation";

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState(signInAction, initialFormState);
  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="next" value={next} />
      <FormMessage status={state.status} message={state.message} />
      {state.code === "email_not_confirmed" && state.values?.email ? (
        <ResendConfirmation key={state.values.email} email={state.values.email} />
      ) : null}
      <Field
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        required
        defaultValue={state.values?.email}
        error={state.fields?.email}
      />
      <PasswordField
        label="Password"
        name="password"
        autoComplete="current-password"
        required
        error={state.fields?.password}
      />
      <div className="text-right text-sm">
        <Link
          href="/forgot-password"
          className="font-semibold text-action underline-offset-4 hover:underline"
        >
          Forgot password?
        </Link>
      </div>
      <SubmitButton pendingText="Signing in…">Sign in</SubmitButton>
    </form>
  );
}
