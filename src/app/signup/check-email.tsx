"use client";

import { useEffect, useState, useTransition } from "react";
import { resendVerificationAction } from "@/modules/auth/actions";
import { FormMessage } from "@/components/form";

const COOLDOWN_SECONDS = 60;

/** Shown after sign-up: resend the link, or start again with a different email. */
export function CheckEmail({
  email,
  message,
  onWrongEmail,
}: {
  email: string;
  message: string;
  onWrongEmail: () => void;
}) {
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<{ status: string; message?: string } | null>(null);
  const [wait, setWait] = useState(COOLDOWN_SECONDS);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  return (
    <div className="space-y-4">
      <FormMessage status="success" message={message} />
      <p className="text-sm text-muted">Didn&rsquo;t get it? Check your spam folder, then:</p>
      <button
        type="button"
        disabled={pending || wait > 0}
        onClick={() =>
          start(async () => {
            const r = await resendVerificationAction(email);
            setStatus(r);
            setWait(COOLDOWN_SECONDS);
          })
        }
        className="flex min-h-12 w-full items-center justify-center rounded-xl border border-action font-semibold text-action disabled:opacity-60"
      >
        {pending ? "Sending…" : wait > 0 ? `Resend email in ${wait}s` : "Resend email"}
      </button>
      {status ? <FormMessage status={status.status} message={status.message} /> : null}
      <button
        type="button"
        onClick={onWrongEmail}
        className="w-full text-center text-sm font-semibold text-action underline underline-offset-4"
      >
        Wrong email? Start again
      </button>
    </div>
  );
}
