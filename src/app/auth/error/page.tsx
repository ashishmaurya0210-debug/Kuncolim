import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "@/components/auth-card";

export const metadata: Metadata = { title: "Link expired" };

export default function AuthErrorPage() {
  return (
    <AuthCard
      title="This link has expired"
      subtitle="Verification and reset links work once and expire after a while."
    >
      <div className="space-y-3 text-sm">
        <Link
          href="/login"
          className="flex min-h-12 items-center justify-center rounded-xl bg-action font-semibold text-action-foreground"
        >
          Go to sign in
        </Link>
        <Link
          href="/forgot-password"
          className="flex min-h-12 items-center justify-center rounded-xl border border-line font-semibold"
        >
          Request a new reset link
        </Link>
        <p className="pt-1 text-center text-muted">
          Confirming a new account? Sign in with your email and password and choose{" "}
          <strong>Send a new confirmation link</strong>.
        </p>
      </div>
    </AuthCard>
  );
}
