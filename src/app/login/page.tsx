import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth-card";
import { safeNextPath } from "@/lib/redirects";
import { getViewer } from "@/modules/auth/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const supportEmail = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? null;

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  const nextPath = safeNextPath(next, "");
  if (await getViewer()) redirect(nextPath || "/mart");

  return (
    <AuthCard
      title="Sign in"
      subtitle="Order from Cuncolim shops and collect on campus."
      footer={
        <>
          New to Kuncolim?{" "}
          <Link
            href="/signup"
            className="font-semibold text-action underline-offset-4 hover:underline"
          >
            Create an account
          </Link>
        </>
      }
    >
      <LoginForm next={nextPath} />
      <p className="mt-5 border-t border-line pt-4 text-center text-sm text-muted">
        Are you a shop owner? Shops join by invitation from the Kuncolim team.
        {supportEmail ? (
          <>
            {" "}
            <a
              href={`mailto:${supportEmail}?subject=Kuncolim%20shop%20enquiry`}
              className="font-semibold text-action underline-offset-4 hover:underline"
            >
              Contact us
            </a>
          </>
        ) : null}
      </p>
    </AuthCard>
  );
}
