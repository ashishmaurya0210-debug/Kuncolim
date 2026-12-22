"use client";

import { useActionState } from "react";
import { updatePasswordAction } from "@/modules/auth/actions";
import { initialFormState } from "@/modules/auth/types";
import { AuthCard } from "@/components/auth-card";
import { FormMessage, SubmitButton } from "@/components/form";
import { PasswordField } from "@/components/password-field";

export default function ResetPasswordPage() {
  const [state, action] = useActionState(updatePasswordAction, initialFormState);

  return (
    <AuthCard title="Choose a new password">
      <form action={action} className="space-y-4" noValidate>
        <FormMessage status={state.status} message={state.message} />
        <PasswordField
          label="New password"
          name="password"
          autoComplete="new-password"
          required
          minLength={8}
          error={state.fields?.password}
          hint="At least 8 characters."
        />
        <PasswordField
          label="Confirm new password"
          name="confirm"
          autoComplete="new-password"
          required
          error={state.fields?.confirm}
        />
        <SubmitButton pendingText="Saving…">Save password</SubmitButton>
      </form>
    </AuthCard>
  );
}
