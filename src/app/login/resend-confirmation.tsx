"use client";

import { useState, useTransition } from "react";
import { FormMessage } from "@/components/form";
import { resendVerificationAction } from "@/modules/auth/actions";

/** Shown when sign-in fails because the email is not confirmed yet. */
export function ResendConfirmation({ email }: { email: string }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ status: string; message?: string } | null>(null);

  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={pending || result?.status === "success"}
        onClick={() =>
          start(async () => {
            setResult(await resendVerificationAction(email));
          })
        }
        className="flex min-h-12 w-full items-center justify-center rounded-xl border border-action font-semibold text-action disabled:opacity-60"
      >
        {pending ? "Sending…" : "Send a new confirmation link"}
      </button>
      {result ? <FormMessage status={result.status} message={result.message} /> : null}
    </div>
  );
}
