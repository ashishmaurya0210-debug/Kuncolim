import type { Metadata } from "next";
import Link from "next/link";
import { requireViewer } from "@/modules/auth/session";
import { signOutAction, switchWorkspaceAction } from "@/modules/auth/actions";
import type { AppRole } from "@/modules/auth/types";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Your account" };

const roleLabels: Record<AppRole, string> = {
  student: "Student",
  seller: "Seller",
  admin: "Admin",
};
const workspaceOrder: AppRole[] = ["admin", "seller", "student"];

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const viewer = await requireViewer("/account");
  const { updated, switch: switched } = await searchParams;
  const currentRole =
    viewer.lastWorkspace && viewer.roles.includes(viewer.lastWorkspace)
      ? viewer.lastWorkspace
      : (workspaceOrder.find((r) => viewer.roles.includes(r)) ?? null);
  // Only admins hold more than one role (owner decision, 21 Dec 2026).
  const canSwitch = viewer.roles.includes("admin") && viewer.roles.length > 1;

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
      {switched === "failed" ? (
        <p
          role="alert"
          className="rounded-xl border border-danger/30 bg-red-50 px-4 py-3 text-sm text-danger"
        >
          Could not switch workspace. Try again.
        </p>
      ) : null}

      {viewer.roles.length === 0 ? (
        <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm">
          Your account is not linked to a campus yet. Sign up with your NIT Goa student email, or
          ask the Kuncolim team to add you.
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

      {canSwitch ? (
        <section
          aria-labelledby="switch-heading"
          className="space-y-3 rounded-2xl border border-line bg-white p-5 shadow-sm"
        >
          <div>
            <h2 id="switch-heading" className="text-lg font-semibold">
              Switch workspace
            </h2>
            <p className="text-sm text-muted">Kuncolim opens the workspace you used last.</p>
          </div>
          <form action={switchWorkspaceAction} className="grid gap-2">
            {workspaceOrder
              .filter((r) => viewer.roles.includes(r))
              .map((r) => {
                const active = r === currentRole;
                return (
                  <button
                    key={r}
                    type="submit"
                    name="workspace"
                    value={r}
                    aria-pressed={active}
                    className={
                      "flex min-h-12 items-center justify-between rounded-xl border px-4 text-left font-semibold " +
                      (active ? "border-action bg-action-soft" : "border-line")
                    }
                  >
                    <span>
                      {r === "student"
                        ? "Student — shop Mart and Food Court"
                        : `${roleLabels[r]} workspace`}
                    </span>
                    {active ? (
                      <span className="text-sm text-action">Current</span>
                    ) : (
                      <span aria-hidden="true">→</span>
                    )}
                  </button>
                );
              })}
          </form>
        </section>
      ) : null}

      <section className="rounded-2xl border border-line bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-lg font-semibold">Your details</h2>
        <ProfileForm fullName={viewer.fullName ?? ""} phone={viewer.phone ?? ""} />
      </section>

      <nav className="grid gap-2" aria-label="Your lists">
        {viewer.roles.includes("student") ? (
          <Link
            href="/saved"
            className="flex min-h-12 items-center justify-between rounded-xl border border-line px-4 font-semibold"
          >
            Saved items <span aria-hidden="true">→</span>
          </Link>
        ) : null}
        {!canSwitch && viewer.roles.includes("seller") ? (
          <Link
            href="/seller"
            className="flex min-h-12 items-center justify-between rounded-xl border border-line px-4 font-semibold"
          >
            Seller workspace <span aria-hidden="true">→</span>
          </Link>
        ) : null}
      </nav>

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
