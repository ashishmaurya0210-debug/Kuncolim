"use client";

import { useActionState } from "react";
import { updateProfileAction } from "@/modules/auth/actions";
import { initialFormState } from "@/modules/auth/types";
import { Field, FormMessage, SubmitButton } from "@/components/form";

export function ProfileForm({ fullName, phone }: { fullName: string; phone: string }) {
  const [state, action] = useActionState(updateProfileAction, initialFormState);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage status={state.status} message={state.message} />
      <Field
        label="Full name"
        name="fullName"
        autoComplete="name"
        required
        defaultValue={state.values?.fullName ?? fullName}
        error={state.fields?.fullName}
      />
      <Field
        label="Mobile number"
        name="phone"
        type="tel"
        autoComplete="tel-national"
        inputMode="numeric"
        defaultValue={state.values?.phone ?? phone}
        error={state.fields?.phone}
        hint="Shared with a seller only while your order is out for delivery."
      />
      <SubmitButton pendingText="Saving…">Save details</SubmitButton>
    </form>
  );
}
