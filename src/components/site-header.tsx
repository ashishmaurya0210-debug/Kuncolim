import Link from "next/link";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4">
        <Link
          href="/"
          className="flex min-h-11 items-center gap-2 text-lg font-bold tracking-tight text-brand"
        >
          <span
            aria-hidden="true"
            className="grid size-8 place-items-center rounded-lg bg-brand text-sm text-white"
          >
            K
          </span>
          Kuncolim
        </Link>
      </div>
    </header>
  );
}
