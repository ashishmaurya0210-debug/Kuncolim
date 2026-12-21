import type { Metadata } from "next";
import Link from "next/link";
import { requireViewer } from "@/modules/auth/session";
import { signOutAction } from "@/modules/auth/actions";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Your account" };

const roleLabels = { student: "Student", seller: "Seller", admin: "Admin" } as const;

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const viewer = await requireViewer("/account");
  const { updated } = await searchParams;

  return (
    <div className="mx-auto w-full max-w-md space-y-6 py-2">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Your account</h1>
        <p className="text-muted">{viewer.email}</p>
      </div>

      {updated === "password" ? (
        <p role="status" className="rounded-xl bg-action-soft px-4 py-3 text-sm">
          Your password has been updated.
        </p>
      ) : null}

      {viewer.roles.length === 0 ? (
        <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm">
          Your account is not linked to a campus yet. Sign up with your college email, or ask the
          Kuncolim team to add you.
        </p>
      ) : (
        <ul className="flex flex-wrap gap-2" aria-label="Your roles">
          {viewer.roles.map((role) => (
            <li key={role} className="rounded-full bg-action-soft px-3 py-1 text-sm font-semibold">
              {roleLabels[role]}
            </li>
          ))}
        </ul>
      )}

      <section className="rounded-2xl border border-line bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-lg font-semibold">Your details</h2>
        <ProfileForm fullName={viewer.fullName ?? ""} phone={viewer.phone ?? ""} />
      </section>

      {(viewer.roles.includes("seller") || viewer.roles.includes("admin")) && (
        <nav className="grid gap-2" aria-label="Workspaces">
          {viewer.roles.includes("seller") && (
            <Link
              href="/seller"
              className="flex min-h-12 items-center rounded-xl border border-line px-4 font-semibold"
            >
              Seller workspace
            </Link>
          )}
          {viewer.roles.includes("admin") && (
            <Link
              href="/admin"
              className="flex min-h-12 items-center rounded-xl border border-line px-4 font-semibold"
            >
              Admin workspace
            </Link>
          )}
        </nav>
      )}

      <div className="flex items-center justify-between text-sm">
        <Link
          href="/forgot-password"
          className="font-semibold text-action underline-offset-4 hover:underline"
        >
          Change password
        </Link>
        <form action={signOutAction}>
          <button
            type="submit"
            className="min-h-11 rounded-xl border border-line px-4 font-semibold"
          >
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
