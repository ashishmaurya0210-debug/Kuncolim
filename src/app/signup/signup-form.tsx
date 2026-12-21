"use client";

import { useActionState } from "react";
import { signUpAction } from "@/modules/auth/actions";
import { initialFormState } from "@/modules/auth/types";
import { Field, FormMessage, SubmitButton } from "@/components/form";

export function SignUpForm() {
  const [state, action] = useActionState(signUpAction, initialFormState);

  if (state.status === "success") {
    return <FormMessage status="success" message={state.message} />;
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
        hint="Use your NIT Goa email. We'll send a verification link."
      />
      <Field
        label="Password"
        name="password"
        type="password"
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
