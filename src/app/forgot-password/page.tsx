"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordResetAction } from "@/modules/auth/actions";
import { initialFormState } from "@/modules/auth/types";
import { AuthCard } from "@/components/auth-card";
import { Field, FormMessage, SubmitButton } from "@/components/form";

export default function ForgotPasswordPage() {
  const [state, action] = useActionState(requestPasswordResetAction, initialFormState);

  return (
    <AuthCard
      title="Reset your password"
      subtitle="We'll email you a link to choose a new password."
      footer={
        <Link
          href="/login"
          className="font-semibold text-action underline-offset-4 hover:underline"
        >
          Back to sign in
        </Link>
      }
    >
      {state.status === "success" ? (
        <FormMessage status="success" message={state.message} />
      ) : (
        <form action={action} className="space-y-4" noValidate>
          <FormMessage status={state.status} message={state.message} />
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
          <SubmitButton pendingText="Sending…">Send reset link</SubmitButton>
        </form>
      )}
    </AuthCard>
  );
}
