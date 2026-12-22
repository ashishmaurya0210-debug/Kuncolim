"use client";

import { useActionState, useState } from "react";
import { signUpAction } from "@/modules/auth/actions";
import { initialFormState } from "@/modules/auth/types";
import { Field, FormMessage, SubmitButton } from "@/components/form";
import { PasswordField } from "@/components/password-field";
import { CheckEmail } from "./check-email";

/** Remounting the form (new key) clears it for "Wrong email? Start again". */
export function SignUpForm() {
  const [attempt, setAttempt] = useState(0);
  return <SignUpAttempt key={attempt} onRestart={() => setAttempt((a) => a + 1)} />;
}

function SignUpAttempt({ onRestart }: { onRestart: () => void }) {
  const [state, action] = useActionState(signUpAction, initialFormState);

  if (state.status === "success" && state.values?.email) {
    return (
      <CheckEmail
        email={state.values.email}
        message={state.message ?? ""}
        onWrongEmail={onRestart}
      />
    );
  }

  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage status={state.status} message={state.message} />
      <Field
        label="Full name"
        name="fullName"
        autoComplete="name"
        required
        defaultValue={state.values?.fullName}
        error={state.fields?.fullName}
      />
      <Field
        label="College email"
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        required
        defaultValue={state.values?.email}
        error={state.fields?.email}
        hint="Your NIT Goa student email, e.g. 24eee1007@nitgoa.ac.in. We'll send a verification link."
      />
      <PasswordField
        label="Password"
        name="password"
        autoComplete="new-password"
        required
        minLength={8}
        error={state.fields?.password}
        hint="At least 8 characters."
      />
      <SubmitButton pendingText="Creating account…">Create account</SubmitButton>
    </form>
  );
}
