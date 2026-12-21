import Link from "next/link";

export function AccessDenied({ area }: { area: string }) {
  return (
    <div className="mx-auto max-w-md space-y-4 rounded-2xl border border-line bg-surface px-5 py-10 text-center">
      <h1 className="text-lg font-bold">You don&rsquo;t have access to the {area}</h1>
      <p className="text-muted">Ask the Kuncolim team if you think this is a mistake.</p>
      <Link
        href="/mart"
        className="inline-flex min-h-11 items-center rounded-xl bg-action px-5 font-semibold text-action-foreground"
      >
        Back to shopping
      </Link>
    </div>
  );
}
