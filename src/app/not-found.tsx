import Link from "next/link";

export default function NotFound() {
  return (
    <div className="space-y-4 py-10 text-center">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p className="text-muted">The page you&rsquo;re looking for doesn&rsquo;t exist.</p>
      <Link
        href="/"
        className="inline-flex min-h-11 items-center rounded-lg bg-action px-5 font-medium text-action-foreground"
      >
        Go home
      </Link>
    </div>
  );
}
