import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth-card";
import { safeNextPath } from "@/lib/redirects";
import { getViewer } from "@/modules/auth/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  const nextPath = safeNextPath(next);
  if (await getViewer()) redirect(nextPath);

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
    </AuthCard>
  );
}
